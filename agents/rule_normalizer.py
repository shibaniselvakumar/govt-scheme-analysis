"""
Rule Normalizer: Converts benchmark operator-based rules to canonical structured format.

Benchmark format: [{"field": "...", "op": "...", "value": ...}]
Canonical format: {"rules": [...], "logic": "AND", "metadata": {...}}

Supported operators: eq, neq, in, gte, lte, gt, lt
Handles normalization of strings, lists, case, whitespace.
"""

import json
import logging
from typing import List, Dict, Any, Tuple, Optional

# Configure logging
logging.basicConfig(level=logging.WARNING)
logger = logging.getLogger(__name__)


class RuleNormalizer:
    """Normalizes benchmark rules to canonical structured format."""
    
    # List of known boolean fields
    BOOLEAN_FIELDS = {
        "bank_defaulter", "is_bank_defaulter",
        "prior_solar_subsidy", "prior_housing_scheme", "has_prior_govt_scheme",
        "below_poverty_line",
        "disability",
        "roof_suitable_solar", "electricity_connection",
        "pucca_house_owned", "owns_land",
        "has_existing_loan"
    }
    
    # List of known numeric fields (other than age/income)
    NUMERIC_FIELDS = {
        "disability_percentage", "family_size", "age", "annual_income_inr", 
        "annual_income", "income", "max_income", "max_loan_amount", "loan_amount"
    }
    
    # Supported operators
    SUPPORTED_OPERATORS = {"eq", "neq", "in", "gte", "lte", "gt", "lt"}
    
    def __init__(self):
        """Initialize normalizer with statistics tracking."""
        self.stats = {
            "total_rules_processed": 0,
            "successful_normalizations": 0,
            "unsupported_operators": [],
            "unrecognized_fields": [],
            "warnings": []
        }
    
    def reset_stats(self):
        """Reset statistics counters."""
        self.stats = {
            "total_rules_processed": 0,
            "successful_normalizations": 0,
            "unsupported_operators": [],
            "unrecognized_fields": [],
            "warnings": []
        }
    
    def normalize_benchmark_rules(
        self,
        benchmark_rules: List[Dict[str, Any]],
        scheme_id: str = None,
        scheme_name: str = None,
        source: str = "indiaWelfare-606"
    ) -> Dict[str, Any]:
        """
        Convert benchmark operator-based rules to canonical structured format.
        
        Args:
            benchmark_rules: List of {field, op, value} dicts from benchmark
            scheme_id: Optional scheme identifier
            scheme_name: Optional scheme name
            source: Data source (default: indiaWelfare-606)
        
        Returns:
            Canonical rules dict with structure:
            {
                "rules": [{"field": str, "op": str, "value": any, "required": bool, "description": str}],
                "logic": "AND" | "OR",
                "metadata": {"source": str, "scheme_id": str, ...}
            }
        """
        self.reset_stats()
        canonical_rules = []
        
        if not isinstance(benchmark_rules, list):
            logger.warning(f"benchmark_rules is not a list: {type(benchmark_rules)}")
            benchmark_rules = [benchmark_rules] if benchmark_rules else []
        
        for rule in benchmark_rules:
            self.stats["total_rules_processed"] += 1
            
            if not isinstance(rule, dict):
                logger.warning(f"Rule is not a dict: {rule}")
                continue
            
            field = rule.get("field", "").strip()
            op = rule.get("op", "").strip().lower()
            value = rule.get("value")
            
            # Validate operator
            if op not in self.SUPPORTED_OPERATORS:
                self.stats["unsupported_operators"].append(f"{field}:{op}")
                logger.warning(f"Unsupported operator '{op}' for field '{field}'")
                continue
            
            # Normalize the rule
            normalized = self._normalize_rule(field, op, value)
            if normalized:
                canonical_rules.append(normalized)
                self.stats["successful_normalizations"] += 1
        
        return {
            "rules": canonical_rules,
            "logic": "AND",  # Default logic
            "metadata": {
                "source": source,
                "scheme_id": scheme_id,
                "scheme_name": scheme_name,
                "normalized_at": "2026-09-11",
                "normalization_stats": self.stats
            }
        }
    
    def _normalize_rule(self, field: str, op: str, value: Any) -> Optional[Dict[str, Any]]:
        """
        Normalize a single rule based on field type and operator.
        
        Args:
            field: Rule field name
            op: Rule operator (eq, in, gte, lte, etc.)
            value: Rule value
        
        Returns:
            Normalized rule dict or None if normalization fails
        """
        if not field:
            logger.warning(f"Empty field name")
            return None
        
        # Case 1: Age field (numeric, usually gte/lte for range)
        if field.lower() == "age":
            return self._normalize_age(op, value)
        
        # Case 2: Income fields (annual_income, max_income)
        elif field.lower() in ["annual_income", "income", "max_income"]:
            return self._normalize_income(field, op, value)
        
        # Case 3: Gender (string/list, case-insensitive)
        elif field.lower() == "gender":
            return self._normalize_gender(op, value)
        
        # Case 4: State (string/list, case-insensitive)
        elif field.lower() == "state":
            return self._normalize_state(op, value)
        
        # Case 5: Occupation (string/list, case-insensitive)
        elif field.lower() == "occupation":
            return self._normalize_occupation(op, value)
        
        # Case 6: Boolean fields
        elif field.lower() in self.BOOLEAN_FIELDS:
            return self._normalize_boolean(field, op, value)
        
        # Case 7: Other numeric fields
        elif field.lower() in self.NUMERIC_FIELDS:
            return self._normalize_numeric(field, op, value)
        
        # Case 8: List fields (generic in operator)
        elif op == "in":
            return self._normalize_list_field(field, op, value)
        
        # Case 9: String equality on any field
        elif op == "eq":
            return self._normalize_string_field(field, op, value)
        
        # Case 10: Generic comparison on any field
        elif op in ["gte", "lte", "gt", "lt", "neq"]:
            return self._normalize_generic_comparison(field, op, value)
        
        else:
            logger.warning(f"Could not normalize rule: {field} {op} {value}")
            return None
    
    def _normalize_age(self, op: str, value: Any) -> Dict[str, Any]:
        """Normalize age range rule (gte/lte)."""
        try:
            age_val = int(value)
            return {
                "field": "age",
                "op": op,
                "value": age_val,
                "required": True,
                "description": f"Age {op} {age_val}"
            }
        except (ValueError, TypeError):
            logger.warning(f"Cannot convert age value to int: {value}")
            return None
    
    def _normalize_income(self, field: str, op: str, value: Any) -> Dict[str, Any]:
        """Normalize income rule (keep as annual_income, preserve value)."""
        try:
            income_val = int(value)
            # Normalize field name to 'annual_income'
            return {
                "field": "annual_income",
                "op": op,
                "value": income_val,
                "required": True,
                "description": f"Annual income {op} ₹{income_val:,}"
            }
        except (ValueError, TypeError):
            logger.warning(f"Cannot convert income value to int: {value}")
            return None
    
    def _normalize_gender(self, op: str, value: Any) -> Dict[str, Any]:
        """Normalize gender rule (case-insensitive)."""
        if op == "eq":
            gender_val = str(value).strip().lower()
            return {
                "field": "gender",
                "op": "eq",
                "value": gender_val,
                "required": True,
                "description": f"Gender is {gender_val}"
            }
        elif op == "in":
            # Parse comma-separated or list value
            if isinstance(value, str):
                vals = [v.strip().lower() for v in value.split(",")]
            elif isinstance(value, list):
                vals = [str(v).strip().lower() for v in value]
            else:
                vals = [str(value).strip().lower()]
            
            return {
                "field": "gender",
                "op": "in",
                "value": vals,
                "required": True,
                "description": f"Gender in {vals}"
            }
        else:
            logger.warning(f"Unsupported gender operator: {op}")
            return None
    
    def _normalize_state(self, op: str, value: Any) -> Dict[str, Any]:
        """Normalize state rule (case-insensitive, lowercase)."""
        if op == "eq":
            state_val = str(value).strip().lower()
            return {
                "field": "state",
                "op": "in",  # Normalize eq to in for consistency
                "value": [state_val],
                "required": True,
                "description": f"State is {state_val}"
            }
        elif op == "in":
            # Parse comma-separated or list value
            if isinstance(value, str):
                vals = [v.strip().lower() for v in value.split(",")]
            elif isinstance(value, list):
                vals = [str(v).strip().lower() for v in value]
            else:
                vals = [str(value).strip().lower()]
            
            return {
                "field": "state",
                "op": "in",
                "value": vals,
                "required": True,
                "description": f"State in {vals}"
            }
        else:
            logger.warning(f"Unsupported state operator: {op}")
            return None
    
    def _normalize_occupation(self, op: str, value: Any) -> Dict[str, Any]:
        """Normalize occupation rule (case-insensitive, lowercase)."""
        if op == "eq":
            occ_val = str(value).strip().lower()
            return {
                "field": "occupation",
                "op": "in",  # Normalize eq to in for consistency
                "value": [occ_val],
                "required": True,
                "description": f"Occupation is {occ_val}"
            }
        elif op == "in":
            # Parse comma-separated or list value
            if isinstance(value, str):
                vals = [v.strip().lower() for v in value.split(",")]
            elif isinstance(value, list):
                vals = [str(v).strip().lower() for v in value]
            else:
                vals = [str(value).strip().lower()]
            
            return {
                "field": "occupation",
                "op": "in",
                "value": vals,
                "required": True,
                "description": f"Occupation in {vals}"
            }
        else:
            logger.warning(f"Unsupported occupation operator: {op}")
            return None
    
    def _normalize_boolean(self, field: str, op: str, value: Any) -> Dict[str, Any]:
        """Normalize boolean field rule (eq only)."""
        if op != "eq":
            logger.warning(f"Boolean field '{field}' with operator '{op}' (only eq supported)")
            return None
        
        # Convert value to boolean
        if isinstance(value, bool):
            bool_val = value
        elif isinstance(value, int):
            bool_val = bool(value)
        elif isinstance(value, str):
            bool_val = value.lower() in ["true", "yes", "1"]
        else:
            bool_val = bool(value)
        
        field_normalized = field.lower()
        return {
            "field": field_normalized,
            "op": "eq",
            "value": bool_val,
            "required": True,
            "description": f"{field_normalized} is {bool_val}"
        }
    
    def _normalize_numeric(self, field: str, op: str, value: Any) -> Dict[str, Any]:
        """Normalize numeric field rule (gte, lte, gt, lt, eq, neq)."""
        try:
            numeric_val = int(value) if isinstance(value, (int, str)) else float(value)
            field_normalized = field.lower()
            return {
                "field": field_normalized,
                "op": op,
                "value": numeric_val,
                "required": True,
                "description": f"{field_normalized} {op} {numeric_val}"
            }
        except (ValueError, TypeError):
            logger.warning(f"Cannot convert numeric value for field '{field}': {value}")
            return None
    
    def _normalize_list_field(self, field: str, op: str, value: Any) -> Dict[str, Any]:
        """Normalize list field rule (in operator, comma-separated or list)."""
        if op != "in":
            return None
        
        # Parse value into list (lowercase for consistency)
        if isinstance(value, str):
            vals = [v.strip().lower() for v in value.split(",")]
        elif isinstance(value, list):
            vals = [str(v).strip().lower() for v in value]
        else:
            vals = [str(value).strip().lower()]
        
        field_normalized = field.lower()
        return {
            "field": field_normalized,
            "op": "in",
            "value": vals,
            "required": True,
            "description": f"{field_normalized} in {vals}"
        }
    
    def _normalize_string_field(self, field: str, op: str, value: Any) -> Dict[str, Any]:
        """Normalize string equality rule (eq operator)."""
        if op != "eq":
            return None
        
        string_val = str(value).strip()
        field_normalized = field.lower()
        
        # Warn if field is unrecognized
        if field_normalized not in ["citizenship", "category", "residence", "housing_type"]:
            if field_normalized not in self.stats["unrecognized_fields"]:
                self.stats["unrecognized_fields"].append(field_normalized)
                logger.warning(f"Unrecognized field: {field_normalized}")
        
        return {
            "field": field_normalized,
            "op": "eq",
            "value": string_val,
            "required": True,
            "description": f"{field_normalized} is {string_val}"
        }
    
    def _normalize_generic_comparison(self, field: str, op: str, value: Any) -> Dict[str, Any]:
        """Normalize generic comparison rule (gte, lte, gt, lt, neq)."""
        field_normalized = field.lower()
        
        # Try to convert to numeric if numeric-like
        try:
            if isinstance(value, (int, float)):
                cmp_val = value
            else:
                cmp_val = int(value)
        except (ValueError, TypeError):
            # Keep as string if not numeric
            cmp_val = str(value).strip()
        
        # Warn if field is unrecognized
        if field_normalized not in self.NUMERIC_FIELDS and field_normalized not in ["age", "annual_income"]:
            if field_normalized not in self.stats["unrecognized_fields"]:
                self.stats["unrecognized_fields"].append(field_normalized)
                logger.warning(f"Unrecognized field for comparison: {field_normalized}")
        
        return {
            "field": field_normalized,
            "op": op,
            "value": cmp_val,
            "required": True,
            "description": f"{field_normalized} {op} {cmp_val}"
        }


# Singleton instance
_normalizer = RuleNormalizer()


def normalize_benchmark_rules(
    benchmark_rules: List[Dict[str, Any]],
    scheme_id: str = None,
    scheme_name: str = None,
    source: str = "indiaWelfare-606"
) -> Dict[str, Any]:
    """
    Convenience function to normalize benchmark rules.
    
    Args:
        benchmark_rules: List of {field, op, value} dicts
        scheme_id: Optional scheme identifier
        scheme_name: Optional scheme name
        source: Data source
    
    Returns:
        Canonical rules dict
    """
    return _normalizer.normalize_benchmark_rules(benchmark_rules, scheme_id, scheme_name, source)


def get_normalizer_stats() -> Dict[str, Any]:
    """Get current normalizer statistics."""
    return _normalizer.stats.copy()
