# agents/eligibility_agent.py

import os
from .ai_agents_base import AIBaseAgent
from pymongo import MongoClient
import json
import re
from bson import ObjectId
from .rule_evaluator import evaluate_canonical_rules


class EligibilityAgent(AIBaseAgent):
    """
    Agent 2: Deterministic eligibility validation + explainable matrix
    """

    def __init__(self, faiss_indexes=None, llm=None, precomputed_rules_file="precomputed_rules_new.json"):
        super().__init__(faiss_indexes or {}, llm)

        client = MongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=5000)
        self.db = client["policy_db"]
        self.collection = self.db["schemes"]

        agents_dir = os.path.dirname(os.path.abspath(__file__))
        project_root = os.path.dirname(agents_dir)

        precomputed_path = os.path.join(project_root, precomputed_rules_file)

        try:
            with open(precomputed_path, "r", encoding="utf-8") as f:
                self.precomputed_rules = json.load(f)
                print(f"Loaded precomputed rules for {len(self.precomputed_rules)} schemes")
        except FileNotFoundError:
            print("Precomputed rules file not found. Falling back to LLM extraction.")
            self.precomputed_rules = {}
        # Optional in-memory benchmark dataset (IndiaWelfare-606)
        self.benchmark_dataset = None
        self.use_benchmark_dataset = False

    # --------------------------------------------------
    # Main public API
    # --------------------------------------------------
    def validate_user_for_schemes(self, user_profile: dict, schemes: list):
        eligible = []
        rejected = []

        user = {
            "age": user_profile.get("age"),
            "gender": user_profile.get("gender", "").lower(),
            "state": user_profile.get("state", "").lower(),
            "occupation": user_profile.get("occupation", "").lower(),
            "monthly_income": user_profile.get("monthly_income")
        }

        scheme_ids = [s["scheme_id"] for s in schemes]

        # If an in-memory benchmark dataset is provided and enabled, use it
        if self.benchmark_dataset and self.use_benchmark_dataset:
            all_schemes_data = {}
            for s in self.benchmark_dataset:
                key = str(s.get("benchmark_id") or s.get("scheme_id") or s.get("_id"))
                all_schemes_data[key] = s
        else:
            # Convert string IDs to ObjectId where possible for MongoDB lookup
            lookup_ids = []
            for sid in scheme_ids:
                try:
                    lookup_ids.append(ObjectId(sid))
                except Exception:
                    # keep original if not a valid ObjectId (some records may use string IDs)
                    lookup_ids.append(sid)

            cursor = self.collection.find({"_id": {"$in": lookup_ids}})
            # Map documents by string form of _id to simplify lookups
            all_schemes_data = {str(s["_id"]): s for s in cursor}

        for scheme in schemes:
            scheme_id = scheme["scheme_id"]
            scheme_data = all_schemes_data.get(str(scheme_id))

            if not scheme_data:
                rejected.append({
                    "_id": scheme_id,
                    "scheme_name": scheme.get("scheme_name"),
                    "final_decision": "REJECTED",
                    "reason": "Scheme not found in DB",
                    "eligibility_matrix": {}
                })
                continue

            canonical_rules = scheme_data.get("canonical_rules")
            if isinstance(canonical_rules, dict) and "rules" in canonical_rules:
                result = self.validate_with_canonical_rules(scheme_data, user_profile)
                response = {
                    "_id": scheme_id,
                    "scheme_id": scheme_id,
                    "scheme_name": scheme_data.get("scheme_name"),
                    "eligibility_rules": self.precomputed_rules.get(str(scheme_id), {}),
                    "eligibility_matrix": {},
                    "eligibility_method": result["method"],
                    "per_rule_results": result.get("per_rule_results", []),
                    "unknown_fields": result.get("unknown_fields", []),
                    "final_decision": "ELIGIBLE" if result["eligible"] else "REJECTED",
                }
                failures = [
                    f"{rule.get('field', 'rule')}: {rule.get('reason', 'Rule did not pass')}"
                    for rule in response["per_rule_results"]
                    if rule.get("status") in {"FAIL", "UNKNOWN"}
                ]
                if result["eligible"]:
                    eligible.append(response)
                else:
                    response["reason"] = "; ".join(failures) or "Eligibility rules did not pass"
                    rejected.append(response)
                continue

            rules = self.precomputed_rules.get(str(scheme_id), {})
            if not rules:
                print(f"No rules found for {scheme_id}, skipping eligibility checks")
            matrix = self.build_eligibility_matrix(user, rules)

            failed = [
                f"{k}: {v['reason']}"
                for k, v in matrix.items()
                if v["status"] == "FAIL"
            ]

            # Print eligibility matrix for this scheme
            print(f"\n{'='*80}")
            print(f"📋 ELIGIBILITY MATRIX FOR: {scheme_data.get('scheme_name')}")
            print(f"   Scheme ID: {scheme_id}")
            print(f"{'='*80}")
            for criterion, result in matrix.items():
                status_icon = "✅" if result["status"] == "PASS" else "❌"
                print(f"{status_icon} {criterion}: {result['status']}")
                print(f"   Reason: {result['reason']}")
            print(f"{'='*80}\n")

            if not failed:
                eligible.append({
                    "_id": scheme_id,
                    "scheme_id": scheme_id,
                    "scheme_name": scheme_data.get("scheme_name"),
                    "eligibility_rules": rules,
                    "eligibility_matrix": matrix,
                    "final_decision": "ELIGIBLE"
                })
            else:
                rejected.append({
                    "_id": scheme_id,
                    "scheme_id": scheme_id,
                    "scheme_name": scheme_data.get("scheme_name"),
                    "eligibility_matrix": matrix,
                    "final_decision": "REJECTED",
                    "reason": "; ".join(failed)
                })

        return eligible, rejected

    # --------------------------------------------------
    # Canonical rules validation (Phase 2)
    # --------------------------------------------------
    def validate_with_canonical_rules(self, scheme: dict, citizen_profile: dict):
        """
        Evaluate a scheme against a citizen profile using canonical rules.
        
        Args:
            scheme: Scheme dict (should have canonical_rules if normalized)
            citizen_profile: Citizen profile dict (age, gender, state, annual_income_inr, etc.)
        
        Returns:
            {
                "eligible": bool,
                "method": "canonical_rules" | "fallback_matrix",
                "logic": "AND" | "OR",
                "total_rules": int,
                "passed_rules": int,
                "failed_rules": int,
                "unknown_fields": list,
                "per_rule_results": list,
                "eligibility_matrix": dict (if fallback)
            }
        """
        scheme_id = scheme.get("scheme_id") or scheme.get("benchmark_id") or scheme.get("_id")
        
        # Try to use canonical rules if available
        canonical_rules = scheme.get("canonical_rules")
        if isinstance(canonical_rules, dict) and "rules" in canonical_rules:
            try:
                eligible, details = evaluate_canonical_rules(
                    citizen_profile, 
                    canonical_rules, 
                    show_details=True
                )
                return {
                    "eligible": eligible,
                    "method": "canonical_rules",
                    "logic": details.get("logic", "AND"),
                    "total_rules": details.get("total_rules", 0),
                    "passed_rules": details.get("passed_rules", 0),
                    "failed_rules": details.get("failed_rules", 0),
                    "unknown_fields": details.get("unknown_fields", []),
                    "per_rule_results": details.get("per_rule_results", [])
                }
            except Exception as e:
                print(f"WARNING: Canonical rules evaluation failed for {scheme_id}: {str(e)[:100]}")
                print(f"Falling back to legacy eligibility matrix...")
        
        # Fallback to legacy matrix logic
        rules = self.precomputed_rules.get(str(scheme_id), {})
        if not rules:
            rules = {}
        
        user = {
            "age": citizen_profile.get("age"),
            "gender": str(citizen_profile.get("gender") or "").lower(),
            "state": str(citizen_profile.get("state") or "").lower(),
            "occupation": str(citizen_profile.get("occupation") or "").lower(),
            "monthly_income": citizen_profile.get("monthly_income")
        }
        
        matrix = self.build_eligibility_matrix(user, rules)
        failed = [k for k, v in matrix.items() if v["status"] == "FAIL"]
        eligible = len(failed) == 0
        
        return {
            "eligible": eligible,
            "method": "fallback_matrix",
            "logic": "AND",
            "total_rules": len(matrix),
            "passed_rules": len(matrix) - len(failed),
            "failed_rules": len(failed),
            "unknown_fields": [],
            "per_rule_results": [
                {
                    "field": field,
                    "op": "legacy",
                    "rule_value": value.get("rule"),
                    "citizen_value": value.get("user_value"),
                    "status": value.get("status"),
                    "reason": value.get("reason"),
                    "required": True,
                }
                for field, value in matrix.items()
            ],
            "eligibility_matrix": matrix
        }

    # --------------------------------------------------
    # Eligibility matrix (single source of truth)
    # --------------------------------------------------
    def build_eligibility_matrix(self, user: dict, rules: dict):
        matrix = {}

        # -------- Age --------
        age = user.get("age")
        min_age = rules.get("min_age")
        max_age = rules.get("max_age")

        if min_age is not None or max_age is not None:
            status = "PASS"
            reason = None

            if min_age is not None and age < min_age:
                status = "FAIL"
                reason = f"Age {age} is below minimum {min_age}"

            if max_age is not None and age > max_age:
                status = "FAIL"
                reason = f"Age {age} exceeds maximum {max_age}"

            matrix["age"] = {
                "rule": {"min_age": min_age, "max_age": max_age},
                "user_value": age,
                "status": status,
                "reason": reason
            }

        # -------- Gender --------
        rule_gender = rules.get("gender")
        if rule_gender:
            user_gender = user.get("gender")
            status = "PASS"
            reason = None

            if isinstance(rule_gender, str):
                if rule_gender.lower() != "any" and user_gender != rule_gender.lower():
                    status = "FAIL"
                    reason = "Gender mismatch"

            elif isinstance(rule_gender, list):
                allowed = [g.lower() for g in rule_gender if g]
                if user_gender not in allowed:
                    status = "FAIL"
                    reason = "Gender not allowed"

            matrix["gender"] = {
                "rule": rule_gender,
                "user_value": user_gender,
                "status": status,
                "reason": reason
            }

        # -------- State --------
        rule_state = rules.get("state")
        if rule_state:
            user_state = user.get("state")

            allowed = (
                [s.lower() for s in rule_state if s]
                if isinstance(rule_state, list)
                else [rule_state.lower()]
            )

            status = "PASS" if user_state in allowed else "FAIL"

            matrix["state"] = {
                "rule": rule_state,
                "user_value": user_state,
                "status": status,
                "reason": None if status == "PASS" else "State mismatch"
            }

        # -------- Occupation --------
        rule_occ = rules.get("occupation")

        if isinstance(rule_occ, list):
            rule_occ = [o for o in rule_occ if isinstance(o, str)]

        if rule_occ:
            user_occ = user.get("occupation")

            allowed = (
                [o.lower() for o in rule_occ]
                if isinstance(rule_occ, list)
                else [rule_occ.lower()]
            )

            status = "PASS" if user_occ in allowed else "FAIL"

            matrix["occupation"] = {
                "rule": rule_occ,
                "user_value": user_occ,
                "status": status,
                "reason": None if status == "PASS" else "Occupation mismatch"
            }

        # -------- Income --------
        max_income = rules.get("max_income")
        income = user.get("monthly_income")

        if max_income is not None and income is not None:
            status = "PASS" if income <= max_income else "FAIL"

            matrix["income"] = {
                "rule": {"max_income": max_income},
                "user_value": income,
                "status": status,
                "reason": None if status == "PASS" else "Income exceeds limit"
            }

        return matrix

    # --------------------------------------------------
    # LLM utilities (unchanged)
    # --------------------------------------------------
    def safe_json_parse(self, text: str) -> dict:
        text = re.sub(r"^```.*?\n", "", text)
        text = re.sub(r"```$", "", text)
        text = re.sub(r"//.*?\n", "", text)
        text = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
        text = re.sub(r",(\s*[}\]])", r"\1", text)

        match = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if match:
            text = match.group(0)

        try:
            return json.loads(text)
        except json.JSONDecodeError:
            return {}

    def extract_eligibility_rules(self, eligibility_text: str) -> dict:
        """
        Calls LLM to extract eligibility rules as strict JSON
        """
        if not self.llm:
            return {}

        prompt = f"""
You are a data extraction assistant. Your task is to extract eligibility rules from Indian government scheme text and return them as a valid JSON object.

GUIDELINES:
1. Extract eligibility conditions mentioned in the text.
2. Return JSON with ONLY the following keys if present:
   - min_age (number)
   - max_age (number)
   - gender ("Male", "Female", "Any")
   - state (string or list of strings)
   - occupation (string or list of strings)
   - max_income (number, monthly income in INR)
   - category (string)
3. Convert any human-readable descriptions into numeric or standard JSON format:
   - "more than 21 years old" → "min_age": 21
   - "up to 60 years" → "max_age": 60
   - "income below 10,000" → "max_income": 10000
   - Occupation descriptions like "small and marginal farmers" → "occupation": "farmer"
4. If a key is not mentioned in the text, omit it. Do NOT guess.
5. Output MUST be valid JSON only, no extra text, comments, or explanations.

Eligibility Text:
\"\"\"{eligibility_text}\"\"\"

Return JSON only:
"""

        raw = self.generate_answer(prompt, max_tokens=512)
        rules = self.safe_json_parse(raw)
        return rules
    
    def normalize_rules(self, rules: dict) -> dict:
        """
        Convert numeric fields from strings to numbers.
        """
        numeric_keys = ["min_age", "max_age", "max_income"]
        for k in numeric_keys:
            if k in rules and rules[k] is not None:
                try:
                    rules[k] = int(rules[k])
                except ValueError:
                    rules[k] = None  # fallback if conversion fails
        return rules
    

