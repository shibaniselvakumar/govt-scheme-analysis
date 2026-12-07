"""
Phase 2 Integration Tests: EligibilityAgent + Canonical Rules
Tests the integration between EligibilityAgent.validate_with_canonical_rules()
and the normalized rules from RuleNormalizer + RuleEvaluator.
"""

import sys
import os
from pathlib import Path

# Add project root to path
project_root = str(Path(__file__).resolve().parent.parent)
if project_root not in sys.path:
    sys.path.append(project_root)

from agents.eligibility_agent import EligibilityAgent
from agents.rule_normalizer import normalize_benchmark_rules
from agents.rule_evaluator import evaluate_canonical_rules


def test_main_validation_path_uses_canonical_rules():
    """The public agent API must not bypass canonical benchmark rules."""
    agent = EligibilityAgent(faiss_indexes={}, llm=None)
    agent.use_benchmark_dataset = True
    agent.benchmark_dataset = [{
        "benchmark_id": "CANONICAL-API-1",
        "scheme_name": "Canonical API Scheme",
        "canonical_rules": normalize_benchmark_rules([
            {"field": "age", "op": "gte", "value": 18},
        ], scheme_id="CANONICAL-API-1", source="test"),
    }]

    eligible, rejected = agent.validate_user_for_schemes(
        {"age": 16}, [{"scheme_id": "CANONICAL-API-1"}]
    )

    assert not eligible
    assert rejected[0]["eligibility_method"] == "canonical_rules"
    assert rejected[0]["per_rule_results"][0]["status"] == "FAIL"


class TestPhase2Integration:
    """Integration tests for Phase 2"""
    
    def __init__(self):
        self.test_results = {"passed": 0, "failed": 0}
        self.agent = EligibilityAgent(faiss_indexes={}, llm=None)
    
    def assert_equal(self, actual, expected, msg=""):
        if actual == expected:
            return True
        print(f"FAIL: {msg}")
        print(f"  Expected: {expected}")
        print(f"  Actual: {actual}")
        return False
    
    def assert_true(self, condition, msg=""):
        if condition:
            return True
        print(f"FAIL: {msg}")
        return False
    
    def run_test(self, name, test_func):
        """Run a single test and track results"""
        try:
            if test_func():
                self.test_results["passed"] += 1
                print(f"PASS: {name}")
            else:
                self.test_results["failed"] += 1
        except Exception as e:
            self.test_results["failed"] += 1
            print(f"ERROR in {name}: {str(e)}")
    
    # ========== INTEGRATION TESTS ==========
    
    def test_normalize_then_evaluate_pmay_u(self):
        """Test: Normalize PMAY-U rules, then evaluate with agent"""
        benchmark_rules = [
            {"field": "citizenship", "op": "eq", "value": "Indian"},
            {"field": "age", "op": "gte", "value": 18},
            {"field": "age", "op": "lte", "value": 60},
            {"field": "annual_income", "op": "lte", "value": 900000},
        ]
        
        # Normalize
        canonical = normalize_benchmark_rules(
            benchmark_rules,
            scheme_id="TEST-001",
            scheme_name="PMAY-U",
            source="test"
        )
        
        # Build scheme doc
        scheme = {
            "scheme_id": "TEST-001",
            "scheme_name": "PMAY-U",
            "canonical_rules": canonical
        }
        
        # Evaluate with agent
        citizen = {
            "age": 42,
            "gender": "female",
            "state": "maharashtra",
            "annual_income_inr": 850000,
            "citizenship": "Indian"
        }
        
        result = self.agent.validate_with_canonical_rules(scheme, citizen)
        
        return (
            self.assert_equal(result["method"], "canonical_rules", "Should use canonical_rules method") and
            self.assert_equal(result["eligible"], True, "Citizen should be eligible") and
            self.assert_equal(result["logic"], "AND", "Logic should be AND") and
            self.assert_true(result["passed_rules"] >= 4, "Should pass all 4+ rules")
        )
    
    def test_fallback_when_no_canonical_rules(self):
        """Test: Fall back to legacy matrix when canonical_rules absent"""
        scheme = {
            "scheme_id": "TEST-002",
            "scheme_name": "Legacy Scheme",
            # No canonical_rules
        }
        
        citizen = {
            "age": 30,
            "gender": "male",
            "state": "karnataka",
            "monthly_income": 50000
        }
        
        result = self.agent.validate_with_canonical_rules(scheme, citizen)
        
        return (
            self.assert_equal(result["method"], "fallback_matrix", "Should use fallback_matrix") and
            self.assert_true("eligibility_matrix" in result, "Should have eligibility_matrix in fallback")
        )
    
    def test_missing_field_unknown_status(self):
        """Test: Missing fields return UNKNOWN, not eligible"""
        benchmark_rules = [
            {"field": "citizenship", "op": "eq", "value": "Indian"},
            {"field": "age", "op": "gte", "value": 18},
        ]
        
        canonical = normalize_benchmark_rules(
            benchmark_rules,
            scheme_id="TEST-003",
            scheme_name="Test Scheme",
            source="test"
        )
        
        scheme = {
            "scheme_id": "TEST-003",
            "canonical_rules": canonical
        }
        
        # Citizen missing citizenship
        citizen = {
            "age": 30,
            "gender": "male"
        }
        
        result = self.agent.validate_with_canonical_rules(scheme, citizen)
        
        return (
            self.assert_equal(result["method"], "canonical_rules", "Should use canonical_rules") and
            self.assert_equal(result["eligible"], False, "Should NOT be eligible (missing citizenship)") and
            self.assert_true("citizenship" in result["unknown_fields"], "Should track unknown citizenship")
        )
    
    def test_multiple_citizens_eligible_ineligible(self):
        """Test: Multiple citizens evaluated correctly"""
        benchmark_rules = [
            {"field": "age", "op": "gte", "value": 21},
            {"field": "age", "op": "lte", "value": 65},
            {"field": "annual_income", "op": "lte", "value": 500000},
        ]
        
        canonical = normalize_benchmark_rules(
            benchmark_rules,
            scheme_id="TEST-004",
            scheme_name="Income Support",
            source="test"
        )
        
        scheme = {"scheme_id": "TEST-004", "canonical_rules": canonical}
        
        # Eligible citizen
        citizen1 = {"age": 40, "annual_income_inr": 400000}
        result1 = self.agent.validate_with_canonical_rules(scheme, citizen1)
        
        # Ineligible (income too high)
        citizen2 = {"age": 40, "annual_income_inr": 600000}
        result2 = self.agent.validate_with_canonical_rules(scheme, citizen2)
        
        # Ineligible (age too low)
        citizen3 = {"age": 15, "annual_income_inr": 300000}
        result3 = self.agent.validate_with_canonical_rules(scheme, citizen3)
        
        return (
            self.assert_equal(result1["eligible"], True, "Citizen 1 should be eligible") and
            self.assert_equal(result2["eligible"], False, "Citizen 2 should be ineligible (income)") and
            self.assert_equal(result3["eligible"], False, "Citizen 3 should be ineligible (age)")
        )
    
    def test_boolean_field_evaluation(self):
        """Test: Boolean fields (disability, bank_defaulter) evaluated correctly"""
        benchmark_rules = [
            {"field": "disability", "op": "eq", "value": True},
            {"field": "disability_percentage", "op": "gte", "value": 40},
        ]
        
        canonical = normalize_benchmark_rules(
            benchmark_rules,
            scheme_id="TEST-005",
            scheme_name="Disability Scheme",
            source="test"
        )
        
        scheme = {"scheme_id": "TEST-005", "canonical_rules": canonical}
        
        # Eligible (has disability and high percentage)
        citizen1 = {
            "disability": True,
            "disability_percentage": 60
        }
        result1 = self.agent.validate_with_canonical_rules(scheme, citizen1)
        
        # Ineligible (no disability)
        citizen2 = {
            "disability": False,
            "disability_percentage": 60
        }
        result2 = self.agent.validate_with_canonical_rules(scheme, citizen2)
        
        return (
            self.assert_equal(result1["eligible"], True, "Citizen 1 should be eligible") and
            self.assert_equal(result2["eligible"], False, "Citizen 2 should be ineligible (no disability)")
        )
    
    def test_per_rule_results_structure(self):
        """Test: Per-rule results have correct structure"""
        benchmark_rules = [
            {"field": "age", "op": "gte", "value": 18},
            {"field": "gender", "op": "in", "value": "male,female"},
        ]
        
        canonical = normalize_benchmark_rules(
            benchmark_rules,
            scheme_id="TEST-006",
            scheme_name="Test",
            source="test"
        )
        
        scheme = {"scheme_id": "TEST-006", "canonical_rules": canonical}
        citizen = {"age": 25, "gender": "male"}
        
        result = self.agent.validate_with_canonical_rules(scheme, citizen)
        
        has_per_rule = len(result.get("per_rule_results", [])) > 0
        if has_per_rule:
            first_rule = result["per_rule_results"][0]
            has_fields = all(k in first_rule for k in ["field", "op", "rule_value", "citizen_value", "status"])
            return has_fields
        return False
    
    def test_and_vs_or_logic(self):
        """Test: AND vs OR logic in evaluation"""
        # Test AND logic (default)
        benchmark_rules_and = [
            {"field": "age", "op": "gte", "value": 18},
            {"field": "age", "op": "lte", "value": 25},
        ]
        canonical_and = normalize_benchmark_rules(
            benchmark_rules_and,
            scheme_id="TEST-007A",
            scheme_name="Test AND",
            source="test"
        )
        
        scheme_and = {"scheme_id": "TEST-007A", "canonical_rules": canonical_and}
        citizen = {"age": 20}
        result_and = self.agent.validate_with_canonical_rules(scheme_and, citizen)
        
        # Should pass both rules
        return (
            self.assert_equal(result_and["logic"], "AND", "Default logic should be AND") and
            self.assert_equal(result_and["eligible"], True, "Should pass AND logic")
        )
    
    def test_case_insensitive_gender_state(self):
        """Test: Gender and state comparisons are case-insensitive"""
        benchmark_rules = [
            {"field": "gender", "op": "in", "value": "Male,Female"},
            {"field": "state", "op": "in", "value": "Maharashtra,Gujarat"},
        ]
        
        canonical = normalize_benchmark_rules(
            benchmark_rules,
            scheme_id="TEST-008",
            scheme_name="Test Case Insensitive",
            source="test"
        )
        
        scheme = {"scheme_id": "TEST-008", "canonical_rules": canonical}
        
        # Use mixed case
        citizen = {
            "gender": "MALE",
            "state": "maharashtra"
        }
        
        result = self.agent.validate_with_canonical_rules(scheme, citizen)
        
        return (
            self.assert_equal(result["eligible"], True, "Should match case-insensitively") and
            self.assert_equal(result["passed_rules"], 2, "Should pass both rules")
        )
    
    def test_normalization_stats_preserved(self):
        """Test: Normalization statistics are preserved in canonical_rules"""
        benchmark_rules = [
            {"field": "age", "op": "gte", "value": 18},
            {"field": "unsupported_field", "op": "unknown_op", "value": "test"},
        ]
        
        canonical = normalize_benchmark_rules(
            benchmark_rules,
            scheme_id="TEST-009",
            scheme_name="Test Stats",
            source="test"
        )
        
        # Check metadata
        metadata = canonical.get("metadata", {})
        stats = metadata.get("normalization_stats", {})
        
        return (
            self.assert_true("total_rules_processed" in stats, "Should have total_rules_processed") and
            self.assert_true("successful_normalizations" in stats, "Should have successful_normalizations") and
            self.assert_true("unsupported_operators" in stats, "Should have unsupported_operators")
        )
    
    # ========== RUN ALL TESTS ==========
    
    def run_all_tests(self):
        """Run all integration tests"""
        print("\n" + "=" * 80)
        print("PHASE 2 INTEGRATION TESTS")
        print("=" * 80 + "\n")
        
        tests = [
            ("normalize_then_evaluate_pmay_u", self.test_normalize_then_evaluate_pmay_u),
            ("fallback_when_no_canonical_rules", self.test_fallback_when_no_canonical_rules),
            ("missing_field_unknown_status", self.test_missing_field_unknown_status),
            ("multiple_citizens_eligible_ineligible", self.test_multiple_citizens_eligible_ineligible),
            ("boolean_field_evaluation", self.test_boolean_field_evaluation),
            ("per_rule_results_structure", self.test_per_rule_results_structure),
            ("and_vs_or_logic", self.test_and_vs_or_logic),
            ("case_insensitive_gender_state", self.test_case_insensitive_gender_state),
            ("normalization_stats_preserved", self.test_normalization_stats_preserved),
        ]
        
        for name, test_func in tests:
            self.run_test(name, test_func)
        
        print("\n" + "=" * 80)
        print(f"INTEGRATION TEST RESULTS: {self.test_results['passed']} PASSED, {self.test_results['failed']} FAILED")
        print("=" * 80 + "\n")
        
        return self.test_results["failed"] == 0


if __name__ == "__main__":
    tester = TestPhase2Integration()
    success = tester.run_all_tests()
    sys.exit(0 if success else 1)
