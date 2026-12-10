import sys
from types import ModuleType

# The pathway agent imports the base agent, which imports the optional local
# model module. The tests below only exercise prompt parsing and curation.
local_llm_stub = ModuleType("llm.local_llm")
local_llm_stub.LocalLLM = object
sys.modules.setdefault("llm.local_llm", local_llm_stub)

from agents.pathway_generation_agent import PathwayGenerationAgent  # noqa: E402


class FakeLLM:
    def __init__(self, output):
        self.output = output
        self.last_prompt = None

    def generate(self, prompt, max_tokens=160, timeout_seconds=None, stop_when=None, raw=False):
        self.last_prompt = prompt
        return self.output


def valid_llm_output():
    return (
        "PRE_APPLICATION:\n- Check the scheme conditions\n"
        "APPLICATION_STEPS:\n- Apply through the official portal\n"
        "POST_APPLICATION:\n- Track the application status"
    )


def incomplete_document_status(document_type="income_certificate", description="Income Certificate"):
    return {
        "final_document_status": "INCOMPLETE",
        "document_validation_matrix": {
            document_type: {"status": "FAIL", "mandatory": True, "description": description}
        },
    }


def test_missing_documents_include_curated_acquisition_steps():
    agent = PathwayGenerationAgent(FakeLLM(valid_llm_output()))
    result = agent.generate_pathway(
        {"scheme_name": "Farmer Support"},
        incomplete_document_status(),
    )
    assert len(result["missing_documents"]) == 1
    step = result["missing_documents"][0]
    assert step.startswith("Income Certificate:")
    assert "e-District" in step or "revenue" in step


def test_missing_documents_are_curated_even_when_the_model_omits_them():
    agent = PathwayGenerationAgent(FakeLLM(valid_llm_output()))
    result = agent.generate_pathway(
        {"scheme_name": "Farmer Support"},
        incomplete_document_status("aadhaar_card", "Aadhaar Card"),
    )
    assert len(result["missing_documents"]) == 1
    assert "Aadhaar Seva Kendra" in result["missing_documents"][0]
    assert "uidai.gov.in" in result["missing_documents"][0]


def test_complete_document_status_returns_no_missing_documents():
    agent = PathwayGenerationAgent(FakeLLM(valid_llm_output()))
    result = agent.generate_pathway(
        {"scheme_name": "Farmer Support"},
        {
            "final_document_status": "COMPLETE",
            "document_validation_matrix": {
                "income_certificate": {"status": "PASS", "mandatory": True},
            },
        },
    )
    assert result["missing_documents"] == []


def test_fallback_still_includes_curated_acquisition_steps():
    class RaisingLLM:
        def generate(self, prompt, max_tokens=600):
            raise RuntimeError("model unavailable")

    agent = PathwayGenerationAgent(RaisingLLM())
    result = agent.generate_pathway(
        {"scheme_name": "Farmer Support"},
        incomplete_document_status("ration_card", "Ration Card"),
    )
    assert any("Ration Card:" in step for step in result["missing_documents"])


def test_prompt_uses_eligibility_matrix_and_document_details():
    llm = FakeLLM(valid_llm_output())
    agent = PathwayGenerationAgent(llm)
    agent.generate_pathway(
        {
            "scheme_name": "Farmer Support",
            "final_decision": "ELIGIBLE",
            "per_rule_results": [
                {"field": "state", "status": "PASS", "profile_value": "Maharashtra"},
                {"field": "age", "status": "UNKNOWN", "profile_value": 41,
                 "reason": "No age rule was found"},
            ],
        },
        {
            "final_document_status": "INCOMPLETE",
            "document_validation_matrix": {
                "income_certificate": {
                    "status": "PASS",
                    "mandatory": True,
                    "description": "Income Certificate",
                    "extracted_evidence": [
                        {"attribute": "income", "normalized_value": 12000, "confidence": 0.82}
                    ],
                    "reconciliation": {
                        "attributes": [
                            {
                                "attribute": "income",
                                "status": "conflicting",
                                "normalized_values": {"profile": 9500, "document": 12000},
                                "reason": "Document value differs from the profile",
                            }
                        ]
                    },
                }
            },
        },
    )

    prompt = llm.last_prompt
    assert "Eligibility (backend eligibility agent)" in prompt
    assert "state: PASS (citizen=Maharashtra)" in prompt
    assert "age: UNKNOWN" in prompt
    assert "Income Certificate: PASS (mandatory)" in prompt
    assert "extracted income = 12000" in prompt
    assert "income: CONFLICTING (profile=9500 vs document=12000" in prompt


def test_prompt_does_not_dump_the_full_scheme_record():
    llm = FakeLLM(valid_llm_output())
    agent = PathwayGenerationAgent(llm)
    huge_text = "policy detail " * 400
    agent.generate_pathway(
        {
            "scheme_name": "Farmer Support",
            "description": huge_text,
            "benefits_text": huge_text,
            "eligibility_text": huge_text,
            "documents_required_text": huge_text,
            "per_rule_results": [],
        },
        incomplete_document_status(),
    )
    assert len(llm.last_prompt) < 4000


def test_labelled_lines_are_parsed_even_when_inline():
    output = (
        "1) Verify income. | 2) Obtain Ration Card. "
        "APPLY: Submit Aadhaar and Income Certificate | Use the e-District portal. "
        "AFTER: Track status online"
    )
    agent = PathwayGenerationAgent(FakeLLM(output))
    result = agent.generate_pathway(
        {"scheme_name": "Farmer Support", "final_decision": "ELIGIBLE"},
        incomplete_document_status("ration_card", "Ration Card"),
    )

    assert "Verify income" in result["pre_application"]
    assert "Obtain Ration Card" in result["pre_application"]
    assert any("Submit Aadhaar" in step for step in result["application_steps"])
    assert "Track status online" in result["post_application"]
    assert any("Ration Card:" in step for step in result["missing_documents"])


def test_labelled_plan_never_returns_empty_sections():
    output = "PREP: Keep proof ready. APPLY: Apply online. AFTER: Track the application."
    agent = PathwayGenerationAgent(FakeLLM(output))
    result = agent.generate_pathway(
        {"scheme_name": "Farmer Support"},
        incomplete_document_status("income_certificate", "Income Certificate"),
    )
    for key in ("pre_application", "application_steps", "post_application"):
        assert result[key]


def test_completion_stop_waits_for_a_finished_final_line():
    agent = PathwayGenerationAgent(FakeLLM(valid_llm_output()))
    assert not agent._complete_enough(
        "PREP: Check proof. APPLY: Apply online. AFTER: Receive acknowledg"
    )
    assert agent._complete_enough(
        "PREP: Check proof. APPLY: Apply online. AFTER: Save the acknowledgement number."
    )

