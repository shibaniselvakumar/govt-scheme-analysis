# agents/pathway_generation_agent.py

from .ai_agents_base import AIBaseAgent
from .document_acquisition_guide import acquisition_steps_for
import json
import re


class PathwayGenerationAgent(AIBaseAgent):
    """
    Agent 3: Pathway Generation Agent
    Converts eligibility + document validation outputs
    into user-friendly application guidance using LLM.
    """

    # Generation budget. Guidance is a short, structured plan, so a larger
    # window only adds latency on CPU inference.
    MAX_NEW_TOKENS = 160
    GENERATION_TIMEOUT_SECONDS = 55.0

    def __init__(self, llm):
        """
        Agent responsible for generating user-friendly guidance pathways
        """
        super().__init__({}, llm)
        self.llm = llm

    def _as_dict(self, value):
        return value if isinstance(value, dict) else {}

    def _missing_documents(self, document_status: dict) -> list[tuple[str, str | None]]:
        """Return the mandatory documents the backend still marks as unresolved."""
        final_status = str(document_status.get("final_document_status", "INCOMPLETE")).upper()
        if final_status == "COMPLETE":
            return []
        validation_matrix = self._as_dict(document_status.get("document_validation_matrix", {}))
        missing = []
        for doc, info in validation_matrix.items():
            info = self._as_dict(info)
            if info.get("status") != "PASS" and info.get("mandatory", True):
                missing.append((doc, info.get("description")))
        return missing

    def _eligibility_lines(self, eligibility_output: dict) -> list[str]:
        """Render the eligibility agent's rule matrix as compact prompt lines."""
        lines: list[str] = []
        decision = eligibility_output.get("final_decision")
        if decision:
            lines.append(f"- Overall decision: {str(decision).upper()}")

        per_rule = eligibility_output.get("per_rule_results")
        if isinstance(per_rule, list):
            for rule in per_rule[:12]:
                rule = self._as_dict(rule)
                field = rule.get("field") or rule.get("attribute") or "rule"
                status = str(rule.get("status", "UNKNOWN")).upper()
                detail_parts = []
                value = rule.get("profile_value")
                if value not in (None, ""):
                    detail_parts.append(f"citizen={value}")
                reason = str(rule.get("reason") or "").strip()
                if reason:
                    detail_parts.append(reason)
                detail = f" ({'; '.join(detail_parts)})" if detail_parts else ""
                lines.append(f"- {field}: {status}{detail}")

        matrix = eligibility_output.get("eligibility_matrix")
        if not lines and isinstance(matrix, dict):
            for field, info in list(matrix.items())[:12]:
                info = self._as_dict(info)
                status = str(info.get("status", "UNKNOWN")).upper()
                reason = str(info.get("reason") or "").strip()
                detail = f" ({reason})" if reason else ""
                lines.append(f"- {field}: {status}{detail}")

        return lines

    def _document_lines(self, document_status: dict) -> list[str]:
        """Render the document agent's validation/reconciliation details compactly."""
        lines: list[str] = []
        matrix = self._as_dict(document_status.get("document_validation_matrix", {}))
        for doc, info in matrix.items():
            info = self._as_dict(info)
            description = info.get("description") or doc
            status = str(info.get("status", "FAIL")).upper()
            duty = "mandatory" if info.get("mandatory", True) else "optional"
            lines.append(f"- {description}: {status} ({duty})")

            evidence = info.get("extracted_evidence")
            if isinstance(evidence, list):
                for item in evidence[:3]:
                    item = self._as_dict(item)
                    attribute = item.get("attribute") or "value"
                    value = item.get("normalized_value", item.get("original_value"))
                    lines.append(f"    extracted {attribute} = {value}")

            reconciliation = info.get("reconciliation")
            attributes = None
            if isinstance(reconciliation, dict):
                attributes = reconciliation.get("attributes")
            elif isinstance(reconciliation, list):
                attributes = reconciliation
            if isinstance(attributes, list):
                for item in attributes[:3]:
                    item = self._as_dict(item)
                    attribute = item.get("attribute") or "value"
                    result = str(item.get("status", "unknown")).upper()
                    values = self._as_dict(item.get("normalized_values"))
                    profile_value = values.get("profile")
                    document_value = values.get("document")
                    comparison = (
                        f"profile={profile_value} vs document={document_value}"
                        if profile_value is not None or document_value is not None
                        else ""
                    )
                    reason = str(item.get("reason") or "").strip()
                    detail = "; ".join(part for part in (comparison, reason) if part)
                    lines.append(f"    {attribute}: {result}" + (f" ({detail})" if detail else ""))

        return lines

    def _fallback_pathway(self, eligibility_output: dict, missing_steps: list[str]) -> dict:
        scheme_name = eligibility_output.get("scheme_name", "the selected scheme")
        fallback = {
            "pre_application": [
                f"Review eligibility conditions for {scheme_name} and keep profile details ready.",
                "Keep ID/address/income proofs ready in clear scanned copies.",
            ],
            "missing_documents": list(missing_steps),
            "application_steps": [
                "Open the official application portal or visit the nearest service center.",
                "Fill all mandatory fields exactly as per your official documents.",
                "Upload required documents and submit the application.",
            ],
            "post_application": [
                "Save the application acknowledgement/ID for tracking.",
                "Track status regularly and respond to verification requests promptly.",
            ],
        }

        return fallback

    def _build_prompt(
        self,
        eligibility_output: dict,
        document_lines: list[str],
        missing_documents: list[tuple[str, str | None]],
    ) -> str:
        scheme_details = self._as_dict(eligibility_output.get("scheme_details", {}))
        scheme_name = eligibility_output.get("scheme_name") or scheme_details.get("scheme_name") or "the scheme"
        scheme_description = str(scheme_details.get("description", ""))[:180]

        eligibility_lines = self._eligibility_lines(eligibility_output)
        eligibility_block = "\n".join(eligibility_lines) if eligibility_lines else "- No rule-level detail returned."
        document_block = "\n".join(document_lines) if document_lines else "- No document validation detail returned."

        missing_names = [description or doc for doc, description in missing_documents]
        missing_block = ", ".join(missing_names) if missing_names else "None"

        return f"""You write a short, practical application plan for an Indian government scheme.
Use only these facts; never invent benefits, fees, or deadlines.

Scheme: {scheme_name}
About: {scheme_description}
Eligibility (backend eligibility agent):
{eligibility_block}
Documents (backend document agent):
{document_block}
Missing mandatory documents (curated how-to-acquire steps are shown separately): {missing_block}

Return EXACTLY 3 lines and nothing else. Use '|' between actions on a line.
No title, no introduction, no numbering, no explanation. End every line with a period.

PREP: <up to two short steps to prepare or fix before applying>
APPLY: <up to two short steps to apply for this scheme>
AFTER: <one short step such as saving the acknowledgement number or tracking the status>

Write the 3 lines now.
PREP: """

    def _complete_enough(self, text: str) -> bool:
        """Stop decoding once the final labelled line is a finished sentence."""
        upper = text.upper()
        index = upper.find("AFTER:")
        if index < 0:
            return False
        tail = text[index + len("AFTER:"):].strip()
        return len(tail) >= 12 and tail.endswith((".", "!", "?"))

    def _split_actions(self, content: str, limit: int) -> list[str]:
        """Turn one labelled line into at most ``limit`` concise actions."""
        if not content:
            return []
        prepared = content.replace("|", "\n")
        parts = re.split(r"(?:\r?\n|;|•|\s+(?=\d+[.)]\s))", prepared)
        actions: list[str] = []
        for part in parts:
            part = part.strip().strip("-*•# ").strip()
            part = re.sub(r"^\d+[.)]\s*", "", part)
            part = re.sub(r"\s+", " ", part).strip(" .;:,")
            if len(part) < 8:
                continue
            if part.lower() in {"none", "not applicable", "n/a"}:
                continue
            if part[0].islower():
                part = part[0].upper() + part[1:]
            if part not in actions:
                actions.append(part)
        return actions[:limit]

    def _parse_plan(self, text: str) -> dict:
        """Parse the three labelled lines, tolerating inline or repeated labels."""
        labels = ("PREP", "APPLY", "AFTER")
        pattern = re.compile(r"\b(PREP|APPLY|AFTER)\s*:", re.IGNORECASE)
        matches = list(pattern.finditer(text))
        buckets = {label: "" for label in labels}
        for index, match in enumerate(matches):
            label = match.group(1).upper()
            end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
            content = text[match.end():end].strip()
            if not buckets[label] and content:
                buckets[label] = content

        return {
            "pre_application": self._split_actions(buckets["PREP"], 2),
            "application_steps": self._split_actions(buckets["APPLY"], 2),
            "post_application": self._split_actions(buckets["AFTER"], 2),
        }

    def _section_defaults(self, scheme_name: str) -> dict:
        return {
            "pre_application": [
                f"Review {scheme_name} eligibility and keep identity, income and residence proofs ready."
            ],
            "application_steps": [
                "Apply through the official portal or the nearest service centre."
            ],
            "post_application": [
                "Save the acknowledgement number and track the application."
            ],
        }

    def generate_pathway(self, eligibility_output: dict, document_status: dict) -> dict:
        """
        Generate full guidance for a scheme. Always generate:
        - Pre-Application
        - Application Steps
        - Post-Application
        - Missing Documents (with acquisition steps) when documents are incomplete
        """
        eligibility_output = self._as_dict(eligibility_output)
        document_status = self._as_dict(document_status)

        missing_documents = self._missing_documents(document_status)
        missing_steps = [
            acquisition_steps_for(doc, description) for doc, description in missing_documents
        ]

        document_lines = self._document_lines(document_status)
        prompt = self._build_prompt(eligibility_output, document_lines, missing_documents)

        print("\n================ LLM PROMPT =================")
        print(prompt, flush=True)
        print("============================================\n")

        try:
            try:
                llm_output = "PREP: " + self.llm.generate(
                    prompt,
                    max_tokens=self.MAX_NEW_TOKENS,
                    timeout_seconds=self.GENERATION_TIMEOUT_SECONDS,
                    stop_when=self._complete_enough,
                    raw=True,
                )
            except TypeError:
                # Test doubles and older LLM wrappers may only accept max_tokens.
                llm_output = self.llm.generate(prompt, max_tokens=self.MAX_NEW_TOKENS)
        except Exception as e:
            print(f"[PATHWAY_LLM_ERROR] {e}")
            return self._fallback_pathway(eligibility_output, missing_steps)

        print("\n================ LLM RAW OUTPUT ==============")
        print(llm_output, flush=True)
        print("============================================\n")

        parsed = self._parse_plan(llm_output or "")
        if not any(parsed.values()):
            parsed = self._parse_sections(llm_output or "", fill_defaults=False)

        if not any(parsed.values()):
            return self._fallback_pathway(eligibility_output, missing_steps)

        scheme_name = eligibility_output.get("scheme_name") or "this scheme"
        defaults = self._section_defaults(scheme_name)
        for key, default in defaults.items():
            if not parsed.get(key):
                parsed[key] = default

        # The acquisition steps are curated and deterministic, so they replace
        # whatever the model produced for this section. An incomplete matrix
        # must never yield an empty missing-documents section.
        parsed["missing_documents"] = list(missing_steps)

        return parsed


    def _parse_sections(self, text: str, fill_defaults: bool = True) -> dict:
        """
        Parse LLM text output into structured sections
        """
        sections = {
            "pre_application": [],
            "missing_documents": [],
            "application_steps": [],
            "post_application": []
        }

        current = None
        for line in text.splitlines():
            stripped = line.strip()
            normalized = stripped.strip("*#_ ").upper()
            if normalized.startswith("PRE_APPLICATION"):
                current = "pre_application"
            elif normalized.startswith("MISSING_DOCUMENTS"):
                current = "missing_documents"
            elif normalized.startswith("APPLICATION_STEPS"):
                current = "application_steps"
            elif normalized.startswith("POST_APPLICATION"):
                current = "post_application"
            elif stripped[:1] in ("-", "*", "•") and current:
                sections[current].append(stripped.lstrip("-*• ").strip())

        # 🔒 HARD FALLBACK: ensure no empty essential sections
        if fill_defaults:
            if not sections["pre_application"]:
                sections["pre_application"] = ["Collect necessary information before applying."]
            if not sections["application_steps"]:
                sections["application_steps"] = ["Visit the concerned department office for application details."]
            if not sections["post_application"]:
                sections["post_application"] = ["Follow up with the department for application status."]

        return sections

    def _clean_json(self, text: str) -> str:
        """
        Utility: extract JSON substring from a text (not currently used)
        """
        text = re.sub(r"^```.*?\n", "", text)
        text = re.sub(r"```$", "", text)
        match = re.search(r"\{.*\}", text, flags=re.DOTALL)
        return match.group(0) if match else "{}"
