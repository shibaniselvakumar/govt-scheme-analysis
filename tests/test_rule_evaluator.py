"""
Unit tests for rule_evaluator.py

Tests evaluation of canonical rules against citizen profiles.
"""

import json
import sys
from pathlib import Path

# Add agents dir to path
sys.path.insert(0, str(Path(__file__).parent.parent / "agents"))

from rule_evaluator import RuleEvaluator, evaluate_canonical_rules


class TestRuleEvaluator:
    """Test suite for rule evaluator."""
    
    def __init__(self):
        self.evaluator = RuleEvaluator()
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
    # Age evaluation tests
    # ============================================================================
    
    def test_age_gte_pass(self):
        """Test age >= evaluation (pass)."""
        citizen = {"age": 25}
        rules = {
            "rules": [{"field": "age", "op": "gte", "value": 18, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "age_gte_pass: eligible")
        self.assert_equal(details["passed_rules"], 1, "age_gte_pass: passed count")
    
    def test_age_gte_fail(self):
        """Test age >= evaluation (fail)."""
        citizen = {"age": 15}
        rules = {
            "rules": [{"field": "age", "op": "gte", "value": 18, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "age_gte_fail: not eligible")
        self.assert_equal(details["failed_rules"], 1, "age_gte_fail: failed count")
    
    def test_age_range_pass(self):
        """Test age range evaluation (both gte and lte pass)."""
        citizen = {"age": 35}
        rules = {
            "rules": [
                {"field": "age", "op": "gte", "value": 18, "required": True},
                {"field": "age", "op": "lte", "value": 60, "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "age_range_pass: eligible")
        self.assert_equal(details["passed_rules"], 2, "age_range_pass: both passed")
    
    def test_age_range_fail_upper(self):
        """Test age range evaluation (exceeds upper limit)."""
        citizen = {"age": 65}
        rules = {
            "rules": [
                {"field": "age", "op": "gte", "value": 18, "required": True},
                {"field": "age", "op": "lte", "value": 60, "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "age_range_fail_upper: not eligible")
        self.assert_equal(details["failed_rules"], 1, "age_range_fail_upper: lte failed")
    
    # ============================================================================
    # Income evaluation tests
    # ============================================================================
    
    def test_income_lte_pass(self):
        """Test annual_income <= evaluation (pass)."""
        citizen = {"annual_income_inr": 800000}  # Note: benchmark uses annual_income_inr
        rules = {
            "rules": [{"field": "annual_income", "op": "lte", "value": 900000, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "income_lte_pass: eligible")
        self.assert_equal(details["passed_rules"], 1, "income_lte_pass: passed")
    
    def test_income_lte_fail(self):
        """Test annual_income <= evaluation (fail)."""
        citizen = {"annual_income_inr": 950000}
        rules = {
            "rules": [{"field": "annual_income", "op": "lte", "value": 900000, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "income_lte_fail: not eligible")
        self.assert_equal(details["failed_rules"], 1, "income_lte_fail: failed")
    
    def test_income_gte_pass(self):
        """Test annual_income >= evaluation (pass)."""
        citizen = {"annual_income_inr": 500000}
        rules = {
            "rules": [{"field": "annual_income", "op": "gte", "value": 400000, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "income_gte_pass: eligible")
    
    # ============================================================================
    # Gender evaluation tests
    # ============================================================================
    
    def test_gender_eq_pass(self):
        """Test gender equality evaluation (pass)."""
        citizen = {"gender": "female"}
        rules = {
            "rules": [{"field": "gender", "op": "eq", "value": "female", "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "gender_eq_pass: eligible")
    
    def test_gender_eq_fail(self):
        """Test gender equality evaluation (fail)."""
        citizen = {"gender": "male"}
        rules = {
            "rules": [{"field": "gender", "op": "eq", "value": "female", "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "gender_eq_fail: not eligible")
    
    def test_gender_eq_case_insensitive(self):
        """Test gender equality with case-insensitive comparison."""
        citizen = {"gender": "Female"}  # Mixed case
        rules = {
            "rules": [{"field": "gender", "op": "eq", "value": "female", "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "gender_case_insensitive: case ignored")
    
    def test_gender_in_pass(self):
        """Test gender membership evaluation (pass)."""
        citizen = {"gender": "female"}
        rules = {
            "rules": [
                {"field": "gender", "op": "in", "value": ["male", "female"], "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "gender_in_pass: eligible")
    
    def test_gender_in_fail(self):
        """Test gender membership evaluation (fail)."""
        citizen = {"gender": "other"}
        rules = {
            "rules": [
                {"field": "gender", "op": "in", "value": ["male", "female"], "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "gender_in_fail: not eligible")
    
    # ============================================================================
    # State evaluation tests
    # ============================================================================
    
    def test_state_in_pass(self):
        """Test state membership evaluation (pass)."""
        citizen = {"state": "Tamil Nadu"}
        rules = {
            "rules": [
                {"field": "state", "op": "in", "value": ["tamil nadu", "karnataka"], "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "state_in_pass: eligible")
    
    def test_state_in_fail(self):
        """Test state membership evaluation (fail)."""
        citizen = {"state": "Delhi"}
        rules = {
            "rules": [
                {"field": "state", "op": "in", "value": ["tamil nadu", "karnataka"], "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "state_in_fail: not eligible")
    
    def test_state_case_insensitive(self):
        """Test state comparison is case-insensitive."""
        citizen = {"state": "KARNATAKA"}  # Uppercase
        rules = {
            "rules": [
                {"field": "state", "op": "in", "value": ["tamil nadu", "karnataka"], "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "state_case_insensitive: case ignored")
    
    # ============================================================================
    # Occupation evaluation tests
    # ============================================================================
    
    def test_occupation_in_pass(self):
        """Test occupation membership evaluation (pass)."""
        citizen = {"occupation": "farmer"}
        rules = {
            "rules": [
                {"field": "occupation", "op": "in", "value": ["farmer", "entrepreneur"], "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "occupation_in_pass: eligible")
    
    def test_occupation_in_fail(self):
        """Test occupation membership evaluation (fail)."""
        citizen = {"occupation": "student"}
        rules = {
            "rules": [
                {"field": "occupation", "op": "in", "value": ["farmer", "entrepreneur"], "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "occupation_in_fail: not eligible")
    
    # ============================================================================
    # Boolean field evaluation tests
    # ============================================================================
    
    def test_boolean_field_true_pass(self):
        """Test boolean field (true value) evaluation (pass)."""
        citizen = {"disability": True}
        rules = {
            "rules": [{"field": "disability", "op": "eq", "value": True, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "bool_true_pass: eligible")
    
    def test_boolean_field_false_pass(self):
        """Test boolean field (false value) evaluation (pass)."""
        citizen = {"is_bank_defaulter": False}
        rules = {
            "rules": [{"field": "is_bank_defaulter", "op": "eq", "value": False, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "bool_false_pass: eligible")
    
    def test_boolean_field_fail(self):
        """Test boolean field evaluation (fail)."""
        citizen = {"is_bank_defaulter": True}
        rules = {
            "rules": [{"field": "is_bank_defaulter", "op": "eq", "value": False, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "bool_fail: not eligible")
    
    # ============================================================================
    # Generic numeric field evaluation tests
    # ============================================================================
    
    def test_numeric_field_gte_pass(self):
        """Test generic numeric field >= evaluation (pass)."""
        citizen = {"disability_percentage": 45}
        rules = {
            "rules": [{"field": "disability_percentage", "op": "gte", "value": 40, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "numeric_gte_pass: eligible")
    
    def test_numeric_field_gte_fail(self):
        """Test generic numeric field >= evaluation (fail)."""
        citizen = {"disability_percentage": 35}
        rules = {
            "rules": [{"field": "disability_percentage", "op": "gte", "value": 40, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "numeric_gte_fail: not eligible")
    
    # ============================================================================
    # Missing field handling tests
    # ============================================================================
    
    def test_missing_field_returns_unknown(self):
        """Test missing field returns UNKNOWN status, not auto-pass."""
        citizen = {"age": 25}  # Missing gender field
        rules = {
            "rules": [{"field": "gender", "op": "eq", "value": "female", "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(details["per_rule_results"][0]["status"], "UNKNOWN", "missing_field: status")
        self.assert_equal(eligible, False, "missing_field: not eligible when unknown required")
        self.assert_true("gender" in details["unknown_fields"], "missing_field: tracked")
    
    def test_missing_field_with_optional_rule(self):
        """Test missing field with optional (required=false) rule."""
        citizen = {"age": 25}
        rules = {
            "rules": [{"field": "gender", "op": "eq", "value": "female", "required": False}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        # Even with optional rule, UNKNOWN should be reported
        self.assert_equal(details["per_rule_results"][0]["status"], "UNKNOWN", "optional_missing: status")
    
    # ============================================================================
    # AND logic tests
    # ============================================================================
    
    def test_and_logic_all_pass(self):
        """Test AND logic with all rules passing."""
        citizen = {"age": 30, "gender": "female", "annual_income_inr": 500000}
        rules = {
            "rules": [
                {"field": "age", "op": "gte", "value": 18, "required": True},
                {"field": "gender", "op": "eq", "value": "female", "required": True},
                {"field": "annual_income", "op": "lte", "value": 900000, "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "and_all_pass: eligible")
        self.assert_equal(details["passed_rules"], 3, "and_all_pass: all passed")
    
    def test_and_logic_one_fails(self):
        """Test AND logic with one rule failing."""
        citizen = {"age": 30, "gender": "male", "annual_income_inr": 500000}
        rules = {
            "rules": [
                {"field": "age", "op": "gte", "value": 18, "required": True},
                {"field": "gender", "op": "eq", "value": "female", "required": True},
                {"field": "annual_income", "op": "lte", "value": 900000, "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "and_one_fails: not eligible")
        self.assert_equal(details["failed_rules"], 1, "and_one_fails: one failed")
    
    # ============================================================================
    # OR logic tests
    # ============================================================================
    
    def test_or_logic_one_passes(self):
        """Test OR logic with one rule passing."""
        citizen = {"age": 30, "gender": "male"}  # Male, not female
        rules = {
            "rules": [
                {"field": "gender", "op": "eq", "value": "female", "required": True},
                {"field": "age", "op": "gte", "value": 18, "required": True}  # This passes
            ],
            "logic": "OR"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "or_one_passes: eligible")
    
    def test_or_logic_all_fail(self):
        """Test OR logic with all rules failing."""
        citizen = {"age": 15, "gender": "male"}  # Too young and male
        rules = {
            "rules": [
                {"field": "gender", "op": "eq", "value": "female", "required": True},
                {"field": "age", "op": "gte", "value": 18, "required": True}
            ],
            "logic": "OR"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "or_all_fail: not eligible")
    
    # ============================================================================
    # Operator tests
    # ============================================================================
    
    def test_neq_operator_pass(self):
        """Test inequality (neq) operator (pass)."""
        citizen = {"gender": "male"}
        rules = {
            "rules": [{"field": "gender", "op": "neq", "value": "female", "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "neq_pass: eligible")
    
    def test_neq_operator_fail(self):
        """Test inequality (neq) operator (fail)."""
        citizen = {"gender": "female"}
        rules = {
            "rules": [{"field": "gender", "op": "neq", "value": "female", "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, False, "neq_fail: not eligible")
    
    def test_gt_operator(self):
        """Test greater than (gt) operator."""
        citizen = {"age": 25}
        rules = {
            "rules": [{"field": "age", "op": "gt", "value": 20, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "gt_pass: eligible")
    
    def test_lt_operator(self):
        """Test less than (lt) operator."""
        citizen = {"age": 65}
        rules = {
            "rules": [{"field": "age", "op": "lt", "value": 70, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "lt_pass: eligible")
    
    # ============================================================================
    # Detailed results test
    # ============================================================================
    
    def test_detailed_results_structure(self):
        """Test detailed results include all required fields."""
        citizen = {"age": 25, "gender": "female"}
        rules = {
            "rules": [
                {"field": "age", "op": "gte", "value": 18, "required": True},
                {"field": "gender", "op": "eq", "value": "female", "required": True}
            ],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules, show_details=True)
        
        # Check main structure
        self.assert_true("eligible" in details, "detailed: has eligible")
        self.assert_true("logic" in details, "detailed: has logic")
        self.assert_true("total_rules" in details, "detailed: has total_rules")
        self.assert_true("passed_rules" in details, "detailed: has passed_rules")
        self.assert_true("failed_rules" in details, "detailed: has failed_rules")
        self.assert_true("per_rule_results" in details, "detailed: has per_rule_results")
        
        # Check per-rule result structure
        if details["per_rule_results"]:
            rule_result = details["per_rule_results"][0]
            self.assert_true("field" in rule_result, "detailed: rule has field")
            self.assert_true("op" in rule_result, "detailed: rule has op")
            self.assert_true("rule_value" in rule_result, "detailed: rule has rule_value")
            self.assert_true("citizen_value" in rule_result, "detailed: rule has citizen_value")
            self.assert_true("status" in rule_result, "detailed: rule has status")
            self.assert_true("reason" in rule_result, "detailed: rule has reason")
    
    # ============================================================================
    # Field alias tests
    # ============================================================================
    
    def test_annual_income_irn_alias(self):
        """Test annual_income_irn field aliasing."""
        citizen = {"annual_income_inr": 800000}
        rules = {
            "rules": [{"field": "annual_income", "op": "lte", "value": 900000, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "alias_income_irn: alias works")
    
    def test_bank_defaulter_alias(self):
        """Test bank_defaulter field aliasing."""
        citizen = {"is_bank_defaulter": False}
        rules = {
            "rules": [{"field": "bank_defaulter", "op": "eq", "value": False, "required": True}],
            "logic": "AND"
        }
        eligible, details = self.evaluator.evaluate_canonical_rules(citizen, rules)
        self.assert_equal(eligible, True, "alias_bank_defaulter: alias works")
    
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
        print("TEST RESULTS: rule_evaluator.py")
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
    tester = TestRuleEvaluator()
    success = tester.run_all_tests()
    sys.exit(0 if success else 1)
