"""
Rule Evaluator: Evaluates canonical structured rules against citizen profiles.

Takes canonical rules and citizen data, returns eligibility decision with detailed
per-rule evaluation results. Supports AND/OR logic, handles missing fields gracefully.
"""

import logging
from typing import Dict, Any, List, Tuple, Optional

# Configure logging
logging.basicConfig(level=logging.WARNING)
logger = logging.getLogger(__name__)


class RuleEvaluator:
    """Evaluates canonical rules against citizen profiles."""
    
    def __init__(self):
        """Initialize evaluator."""
        self.evaluation_log = []
    
    def evaluate_canonical_rules(
        self,
        citizen_profile: Dict[str, Any],
        canonical_rules: Dict[str, Any],
        show_details: bool = True
    ) -> Tuple[bool, Dict[str, Any]]:
        """
        Evaluate canonical rules against a citizen profile.
        
        Args:
            citizen_profile: Citizen data dict with fields like age, gender, state, etc.
            canonical_rules: Canonical rules dict from normalizer with structure:
                {
                    "rules": [...],
                    "logic": "AND" | "OR",
                    "metadata": {...}
                }
            show_details: Whether to include detailed per-rule results
        
        Returns:
            Tuple of (eligible: bool, details: dict) where details includes:
            {
                "eligible": bool,
                "logic": "AND" | "OR",
                "total_rules": int,
                "passed_rules": int,
                "failed_rules": int,
                "unknown_fields": list,
                "per_rule_results": [
                    {
                        "field": str,
                        "op": str,
                        "rule_value": any,
                        "citizen_value": any,
                        "status": "PASS" | "FAIL" | "UNKNOWN",
                        "reason": str,
                        "required": bool
                    },
                    ...
                ]
            }
        """
        self.evaluation_log = []
        
        if not isinstance(canonical_rules, dict):
            logger.error(f"canonical_rules must be dict, got {type(canonical_rules)}")
            return False, {"eligible": False, "error": "Invalid canonical_rules format"}
        
        rules_list = canonical_rules.get("rules", [])
        logic = canonical_rules.get("logic", "AND").upper()
        
        if not rules_list:
            # No rules = default to eligible (as per agent behavior)
            return True, {
                "eligible": True,
                "logic": logic,
                "total_rules": 0,
                "passed_rules": 0,
                "failed_rules": 0,
                "unknown_fields": [],
                "reason": "No rules to evaluate",
                "per_rule_results": []
            }
        
        per_rule_results = []
        unknown_fields = set()
        
        for rule in rules_list:
            result = self._evaluate_rule(citizen_profile, rule, unknown_fields)
            per_rule_results.append(result)
        
        # Determine eligibility based on logic
        if logic == "OR":
            # At least one required rule must pass
            eligible = any(
                r["status"] == "PASS" 
                for r in per_rule_results 
                if r.get("required", True)
            )
        else:  # Default AND
            # All required rules must pass
            eligible = all(
                r["status"] == "PASS" 
                for r in per_rule_results 
                if r.get("required", True)
            )
        
        # Count results
        passed = sum(1 for r in per_rule_results if r["status"] == "PASS")
        failed = sum(1 for r in per_rule_results if r["status"] == "FAIL")
        
        return eligible, {
            "eligible": eligible,
            "logic": logic,
            "total_rules": len(per_rule_results),
            "passed_rules": passed,
            "failed_rules": failed,
            "unknown_fields": sorted(list(unknown_fields)),
            "per_rule_results": per_rule_results if show_details else []
        }
    
    def _evaluate_rule(
        self,
        citizen_profile: Dict[str, Any],
        rule: Dict[str, Any],
        unknown_fields: set
    ) -> Dict[str, Any]:
        """
        Evaluate a single rule against citizen profile.
        
        Args:
            citizen_profile: Citizen data
            rule: Single canonical rule
            unknown_fields: Set to track unknown fields
        
        Returns:
            Rule evaluation result dict
        """
        field = rule.get("field", "unknown").lower()
        op = rule.get("op", "").lower()
        rule_value = rule.get("value")
        required = rule.get("required", True)
        
        # Get citizen value with field mapping
        citizen_value = self._get_citizen_value(citizen_profile, field)
        
        # Check if field exists in citizen profile
        if citizen_value is None:
            unknown_fields.add(field)
            return {
                "field": field,
                "op": op,
                "rule_value": rule_value,
                "citizen_value": None,
                "status": "UNKNOWN",
                "reason": f"Field '{field}' not found in citizen profile",
                "required": required
            }
        
        # Evaluate based on operator
        passed = self._compare_values(citizen_value, op, rule_value, field)
        
        status = "PASS" if passed else "FAIL"
        reason = self._get_comparison_reason(citizen_value, op, rule_value, field, passed)
        
        return {
            "field": field,
            "op": op,
            "rule_value": rule_value,
            "citizen_value": citizen_value,
            "status": status,
            "reason": reason,
            "required": required
        }
    
    def _get_citizen_value(self, citizen_profile: Dict[str, Any], field: str) -> Any:
        """
        Get citizen value for a field, with alias handling.
        
        Args:
            citizen_profile: Citizen data dict
            field: Field name (normalized to lowercase)
        
        Returns:
            Field value or None if not found
        """
        # Direct match
        if field in citizen_profile:
            return citizen_profile[field]
        
        # Field aliases (normalize field names)
        aliases = {
            "annual_income": ["annual_income_inr", "income", "max_income"],
            "is_bank_defaulter": ["bank_defaulter"],
            "has_prior_govt_scheme": ["has_prior_govt_scheme", "prior_government_scheme"],
            "disability_percentage": ["disability_percentage"],
            "caste_category": ["category", "caste"],
            "below_poverty_line": ["bpl", "poverty_line"],
        }
        
        # Check if field is an alias key
        if field in aliases:
            for alias in aliases[field]:
                if alias in citizen_profile:
                    return citizen_profile[alias]
        
        # Check if field matches any alias
        for canonical_field, alias_list in aliases.items():
            if field in alias_list:
                # Try canonical field first
                if canonical_field in citizen_profile:
                    return citizen_profile[canonical_field]
                # Then try other aliases
                for alias in alias_list:
                    if alias in citizen_profile:
                        return citizen_profile[alias]
        
        # Not found
        return None
    
    def _compare_values(self, citizen_val: Any, op: str, rule_val: Any, field: str) -> bool:
        """
        Compare citizen value with rule value using operator.
        
        Args:
            citizen_val: Citizen's value
            op: Operator (eq, neq, in, gte, lte, gt, lt)
            rule_val: Rule's expected value
            field: Field name (for context)
        
        Returns:
            True if comparison passes, False otherwise
        """
        try:
            # Case 1: Equality
            if op == "eq":
                # Case-insensitive comparison for strings
                if isinstance(citizen_val, str) and isinstance(rule_val, str):
                    return citizen_val.lower() == rule_val.lower()
                # Boolean comparison
                elif isinstance(citizen_val, bool) or isinstance(rule_val, bool):
                    return bool(citizen_val) == bool(rule_val)
                # Numeric comparison
                else:
                    return citizen_val == rule_val
            
            # Case 2: Inequality
            elif op == "neq":
                if isinstance(citizen_val, str) and isinstance(rule_val, str):
                    return citizen_val.lower() != rule_val.lower()
                else:
                    return citizen_val != rule_val
            
            # Case 3: Membership (in list)
            elif op == "in":
                # Normalize citizen value for comparison
                if isinstance(citizen_val, str):
                    citizen_val_normalized = citizen_val.lower().strip()
                else:
                    citizen_val_normalized = citizen_val
                
                # Normalize rule values
                if isinstance(rule_val, list):
                    # Case-insensitive comparison for string lists
                    if rule_val and isinstance(rule_val[0], str):
                        rule_val_normalized = [str(v).lower().strip() for v in rule_val]
                    else:
                        rule_val_normalized = rule_val
                    return citizen_val_normalized in rule_val_normalized
                else:
                    # Single value treated as list
                    rule_val_normalized = str(rule_val).lower().strip()
                    return citizen_val_normalized == rule_val_normalized
            
            # Case 4: Greater than or equal
            elif op == "gte":
                # Convert to numeric for comparison
                c_val = self._to_numeric(citizen_val)
                r_val = self._to_numeric(rule_val)
                if c_val is None or r_val is None:
                    return False
                return c_val >= r_val
            
            # Case 5: Less than or equal
            elif op == "lte":
                c_val = self._to_numeric(citizen_val)
                r_val = self._to_numeric(rule_val)
                if c_val is None or r_val is None:
                    return False
                return c_val <= r_val
            
            # Case 6: Greater than
            elif op == "gt":
                c_val = self._to_numeric(citizen_val)
                r_val = self._to_numeric(rule_val)
                if c_val is None or r_val is None:
                    return False
                return c_val > r_val
            
            # Case 7: Less than
            elif op == "lt":
                c_val = self._to_numeric(citizen_val)
                r_val = self._to_numeric(rule_val)
                if c_val is None or r_val is None:
                    return False
                return c_val < r_val
            
            else:
                logger.warning(f"Unknown operator: {op}")
                return False
        
        except Exception as e:
            logger.warning(f"Comparison error for field '{field}': {e}")
            return False
    
    def _to_numeric(self, value: Any) -> Optional[float]:
        """Convert value to numeric for comparison."""
        if isinstance(value, (int, float)):
            return float(value)
        elif isinstance(value, str):
            try:
                return float(value)
            except ValueError:
                return None
        else:
            return None
    
    def _get_comparison_reason(
        self,
        citizen_val: Any,
        op: str,
        rule_val: Any,
        field: str,
        passed: bool
    ) -> str:
        """Generate human-readable reason for comparison result."""
        op_text = {
            "eq": "equals",
            "neq": "does not equal",
            "in": "is in",
            "gte": ">=",
            "lte": "<=",
            "gt": ">",
            "lt": "<"
        }.get(op, op)
        
        status_text = "✓" if passed else "✗"
        
        return f"{status_text} {field}={citizen_val} {op_text} {rule_val}"


# Singleton instance
_evaluator = RuleEvaluator()


def evaluate_canonical_rules(
    citizen_profile: Dict[str, Any],
    canonical_rules: Dict[str, Any],
    show_details: bool = True
) -> Tuple[bool, Dict[str, Any]]:
    """
    Convenience function to evaluate canonical rules.
    
    Args:
        citizen_profile: Citizen data
        canonical_rules: Canonical rules dict from normalizer
        show_details: Whether to include detailed per-rule results
    
    Returns:
        Tuple of (eligible: bool, details: dict)
    """
    return _evaluator.evaluate_canonical_rules(citizen_profile, canonical_rules, show_details)
