"""
Unit tests for rule_normalizer.py

Tests normalization of benchmark rules to canonical format.
"""

import json
import sys
import os
from pathlib import Path

# Add agents dir to path
sys.path.insert(0, str(Path(__file__).parent.parent / "agents"))

from rule_normalizer import RuleNormalizer, normalize_benchmark_rules, get_normalizer_stats


class TestRuleNormalizer:
    """Test suite for rule normalizer."""
    
    def __init__(self):
        self.normalizer = RuleNormalizer()
        self.passed = 0
        self.failed = 0
        self.test_results = []
    
    def assert_equal(self, actual, expected, test_name):
        """Assert equality with detailed output."""
        if actual == expected:
            self.passed += 1
            self.test_results.append(f"PASS: {test_name}")
        else:
            self.failed += 1
            self.test_results.append(
                f"FAIL: {test_name}\n  Expected: {expected}\n  Got: {actual}"
            )
    
    def assert_true(self, condition, test_name):
        """Assert condition is true."""
        if condition:
            self.passed += 1
            self.test_results.append(f"PASS: {test_name}")
        else:
            self.failed += 1
            self.test_results.append(f"FAIL: {test_name}")
    
    # ============================================================================
    # Age normalization tests
    # ============================================================================
    
    def test_age_gte(self):
        """Test age >= normalization."""
        rules = [{"field": "age", "op": "gte", "value": 18}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(len(result["rules"]), 1, "age_gte: rule count")
        self.assert_equal(result["rules"][0]["field"], "age", "age_gte: field")
        self.assert_equal(result["rules"][0]["op"], "gte", "age_gte: operator")
        self.assert_equal(result["rules"][0]["value"], 18, "age_gte: value")
    
    def test_age_range(self):
        """Test age range normalization (gte + lte)."""
        rules = [
            {"field": "age", "op": "gte", "value": 18},
            {"field": "age", "op": "lte", "value": 60}
        ]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(len(result["rules"]), 2, "age_range: rule count")
        self.assert_equal(result["rules"][0]["op"], "gte", "age_range: first op")
        self.assert_equal(result["rules"][0]["value"], 18, "age_range: min age")
        self.assert_equal(result["rules"][1]["op"], "lte", "age_range: second op")
        self.assert_equal(result["rules"][1]["value"], 60, "age_range: max age")
    
    # ============================================================================
    # Income normalization tests
    # ============================================================================
    
    def test_income_annual(self):
        """Test annual_income normalization."""
        rules = [{"field": "annual_income", "op": "lte", "value": 900000}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(len(result["rules"]), 1, "income: rule count")
        self.assert_equal(result["rules"][0]["field"], "annual_income", "income: field normalized")
        self.assert_equal(result["rules"][0]["op"], "lte", "income: operator")
        self.assert_equal(result["rules"][0]["value"], 900000, "income: value preserved")
    
    def test_income_alias_max_income(self):
        """Test max_income alias normalization."""
        rules = [{"field": "max_income", "op": "lte", "value": 750000}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["field"], "annual_income", "income_alias: field")
        self.assert_equal(result["rules"][0]["value"], 750000, "income_alias: value")
    
    # ============================================================================
    # Gender normalization tests
    # ============================================================================
    
    def test_gender_eq(self):
        """Test gender equality normalization."""
        rules = [{"field": "gender", "op": "eq", "value": "Female"}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["field"], "gender", "gender_eq: field")
        self.assert_equal(result["rules"][0]["op"], "eq", "gender_eq: operator")
        self.assert_equal(result["rules"][0]["value"], "female", "gender_eq: lowercase")
    
    def test_gender_in_comma_sep(self):
        """Test gender membership with comma-separated values."""
        rules = [{"field": "gender", "op": "in", "value": "Male,Female"}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["op"], "in", "gender_in: operator")
        self.assert_equal(result["rules"][0]["value"], ["male", "female"], "gender_in: parsed list")
    
    def test_gender_in_list(self):
        """Test gender membership with list value."""
        rules = [{"field": "gender", "op": "in", "value": ["Male", "Female"]}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["value"], ["male", "female"], "gender_in_list: parsed")
    
    # ============================================================================
    # State normalization tests
    # ============================================================================
    
    def test_state_in_comma_sep(self):
        """Test state membership with comma-separated values."""
        rules = [{"field": "state", "op": "in", "value": "Tamil Nadu, Karnataka"}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["field"], "state", "state_in: field")
        self.assert_equal(result["rules"][0]["op"], "in", "state_in: operator normalized")
        expected = ["tamil nadu", "karnataka"]
        self.assert_equal(result["rules"][0]["value"], expected, "state_in: lowercase parsed")
    
    def test_state_eq_normalized_to_in(self):
        """Test state equality normalized to 'in' operator."""
        rules = [{"field": "state", "op": "eq", "value": "Maharashtra"}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["op"], "in", "state_eq: operator normalized to in")
        self.assert_equal(result["rules"][0]["value"], ["maharashtra"], "state_eq: as list")
    
    # ============================================================================
    # Occupation normalization tests
    # ============================================================================
    
    def test_occupation_in_comma_sep(self):
        """Test occupation membership with comma-separated values."""
        rules = [
            {"field": "occupation", "op": "in", "value": "farmer,self-employed,entrepreneur"}
        ]
        result = self.normalizer.normalize_benchmark_rules(rules)
        expected = ["farmer", "self-employed", "entrepreneur"]
        self.assert_equal(result["rules"][0]["value"], expected, "occupation_in: parsed")
    
    def test_occupation_eq_normalized_to_in(self):
        """Test occupation equality normalized to 'in' operator."""
        rules = [{"field": "occupation", "op": "eq", "value": "Farmer"}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["op"], "in", "occupation_eq: op normalized")
        self.assert_equal(result["rules"][0]["value"], ["farmer"], "occupation_eq: as list")
    
    # ============================================================================
    # Boolean field normalization tests
    # ============================================================================
    
    def test_boolean_field_false(self):
        """Test boolean field normalization (false value)."""
        rules = [{"field": "bank_defaulter", "op": "eq", "value": False}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["field"], "bank_defaulter", "bool_false: field")
        self.assert_equal(result["rules"][0]["op"], "eq", "bool_false: operator")
        self.assert_equal(result["rules"][0]["value"], False, "bool_false: value")
    
    def test_boolean_field_true(self):
        """Test boolean field normalization (true value)."""
        rules = [{"field": "disability", "op": "eq", "value": True}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["value"], True, "bool_true: value")
    
    def test_boolean_field_int_conversion(self):
        """Test boolean field normalization from int."""
        rules = [{"field": "prior_housing_scheme", "op": "eq", "value": 0}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["value"], False, "bool_int: converted to false")
    
    # ============================================================================
    # Generic numeric field tests
    # ============================================================================
    
    def test_numeric_field_gte(self):
        """Test numeric field with >= operator."""
        rules = [{"field": "disability_percentage", "op": "gte", "value": 40}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["field"], "disability_percentage", "numeric_gte: field")
        self.assert_equal(result["rules"][0]["op"], "gte", "numeric_gte: operator")
        self.assert_equal(result["rules"][0]["value"], 40, "numeric_gte: value")
    
    def test_numeric_field_lte(self):
        """Test numeric field with <= operator."""
        rules = [{"field": "family_size", "op": "lte", "value": 6}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["field"], "family_size", "numeric_lte: field")
        self.assert_equal(result["rules"][0]["value"], 6, "numeric_lte: value")
    
    # ============================================================================
    # Generic list field tests
    # ============================================================================
    
    def test_list_field_in(self):
        """Test generic list field with 'in' operator."""
        rules = [{"field": "education_field", "op": "in", "value": "Agriculture,Healthcare"}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(
            result["rules"][0]["field"], "education_field",
            "list_in: field"
        )
        self.assert_equal(
            result["rules"][0]["value"], ["agriculture", "healthcare"],
            "list_in: parsed (lowercase)"
        )
    
    # ============================================================================
    # Generic string field tests
    # ============================================================================
    
    def test_string_field_eq(self):
        """Test generic string field equality."""
        rules = [{"field": "citizenship", "op": "eq", "value": "Indian"}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["field"], "citizenship", "string_eq: field")
        self.assert_equal(result["rules"][0]["value"], "Indian", "string_eq: value preserved")
    
    # ============================================================================
    # Unsupported operator tests
    # ============================================================================
    
    def test_unsupported_operator(self):
        """Test unsupported operator handling."""
        rules = [{"field": "age", "op": "unknown", "value": 18}]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(len(result["rules"]), 0, "unsupported_op: no rules added")
        self.assert_true(
            "age:unknown" in result["metadata"]["normalization_stats"]["unsupported_operators"],
            "unsupported_op: logged"
        )
    
    # ============================================================================
    # Multi-rule normalization tests
    # ============================================================================
    
    def test_multi_rule_scheme(self):
        """Test normalization of realistic multi-rule scheme (PMAY-U)."""
        rules = [
            {"field": "citizenship", "op": "eq", "value": "Indian"},
            {"field": "age", "op": "gte", "value": 18},
            {"field": "age", "op": "lte", "value": 60},
            {"field": "annual_income", "op": "lte", "value": 900000},
            {"field": "pucca_house_owned", "op": "eq", "value": False},
            {"field": "gender", "op": "in", "value": "male,female"},
            {"field": "state", "op": "in", "value": "Gujarat,Maharashtra"}
        ]
        result = self.normalizer.normalize_benchmark_rules(
            rules,
            scheme_id="IW600-JS-CEN-004",
            scheme_name="PMAY-U"
        )
        
        self.assert_equal(len(result["rules"]), 7, "pmay_u: rule count")
        self.assert_equal(result["logic"], "AND", "pmay_u: logic")
        self.assert_equal(result["metadata"]["scheme_id"], "IW600-JS-CEN-004", "pmay_u: scheme_id")
        self.assert_equal(
            result["metadata"]["normalization_stats"]["successful_normalizations"], 7,
            "pmay_u: all rules normalized"
        )
    
    # ============================================================================
    # Edge case tests
    # ============================================================================
    
    def test_empty_rules(self):
        """Test empty rules list."""
        rules = []
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(len(result["rules"]), 0, "empty_rules: no rules")
        self.assert_equal(result["logic"], "AND", "empty_rules: logic set")
    
    def test_whitespace_normalization(self):
        """Test whitespace handling in values."""
        rules = [
            {"field": "state", "op": "in", "value": "  Tamil Nadu  ,  Karnataka  "},
            {"field": "occupation", "op": "in", "value": "  farmer  ,  entrepreneur  "}
        ]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(
            result["rules"][0]["value"], ["tamil nadu", "karnataka"],
            "whitespace: state cleaned"
        )
        self.assert_equal(
            result["rules"][1]["value"], ["farmer", "entrepreneur"],
            "whitespace: occupation cleaned"
        )
    
    def test_case_normalization(self):
        """Test case normalization for string fields."""
        rules = [
            {"field": "gender", "op": "eq", "value": "FEMALE"},
            {"field": "state", "op": "eq", "value": "Maharashtra"},
            {"field": "occupation", "op": "eq", "value": "FARMER"}
        ]
        result = self.normalizer.normalize_benchmark_rules(rules)
        self.assert_equal(result["rules"][0]["value"], "female", "case: gender lowercase")
        self.assert_equal(result["rules"][1]["value"], ["maharashtra"], "case: state lowercase")
        self.assert_equal(result["rules"][2]["value"], ["farmer"], "case: occupation lowercase")
    
    def test_invalid_input_handling(self):
        """Test handling of invalid input types."""
        # Non-list input
        result = self.normalizer.normalize_benchmark_rules(
            {"field": "age", "op": "gte", "value": 18}
        )
        self.assert_equal(len(result["rules"]), 1, "invalid_input: converted to list")
    
    # ============================================================================
    # Run all tests
    # ============================================================================
    
    def run_all_tests(self):
        """Run all test methods."""
        test_methods = [
            m for m in dir(self)
            if m.startswith("test_") and callable(getattr(self, m))
        ]
        
        for method_name in test_methods:
            method = getattr(self, method_name)
            method()
        
        # Print summary
        print("\n" + "="*80)
        print("TEST RESULTS: rule_normalizer.py")
        print("="*80)
        
        for result in self.test_results:
            print(result)
        
        print("\n" + "-"*80)
        print(f"PASSED: {self.passed}")
        print(f"FAILED: {self.failed}")
        print(f"TOTAL:  {self.passed + self.failed}")
        print("-"*80 + "\n")
        
        return self.failed == 0


if __name__ == "__main__":
    tester = TestRuleNormalizer()
    success = tester.run_all_tests()
    sys.exit(0 if success else 1)
