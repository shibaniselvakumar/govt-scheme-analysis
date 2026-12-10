"""Regression coverage for source-grounded document requirement extraction."""

from agents.document_validation_agent import DocumentValidationAgent


def test_empty_text_is_unknown_and_does_not_use_generic_requirements():
    agent = DocumentValidationAgent(llm=None)
    result = agent.extract_required_documents("SCHEME_EMPTY", "")
    assert result["requirements_status"] == "unknown"
    assert result["required_documents"] == {}


def test_comma_and_sentence_separated_entries_preserve_names():
    agent = DocumentValidationAgent(llm=None)
    docs = agent.get_required_documents(
        "SCHEME_LIST", "Aadhaar Card, Income Certificate. Bank Passbook"
    )
    assert {item["description"] for item in docs.values()} == {
        "Aadhaar Card", "Income Certificate", "Bank Passbook"
    }


def test_conditional_and_optional_status_are_not_marked_mandatory():
    agent = DocumentValidationAgent(llm=None)
    docs = agent.get_required_documents(
        "SCHEME_CONDITIONAL",
        "Caste Certificate if applicable; Death Certificate in case of widow applicants; optional bank statement",
    )
    statuses = {item["description"]: item["requirement_status"] for item in docs.values()}
    assert statuses["Caste Certificate if applicable"] == "conditional"
    assert statuses["Death Certificate in case of widow applicants"] == "conditional"
    assert statuses["optional bank statement"] == "optional"


def test_cache_is_bound_to_source_text_and_scheme_id():
    agent = DocumentValidationAgent(llm=None)
    first = agent.extract_required_documents("S1", "Aadhaar Card")
    changed = agent.extract_required_documents("S1", "Income Certificate")
    other_scheme = agent.extract_required_documents("S2", "Aadhaar Card")
    assert list(first["required_documents"].values())[0]["description"] == "Aadhaar Card"
    assert list(changed["required_documents"].values())[0]["description"] == "Income Certificate"
    assert changed["scheme_id"] == "S1"
    assert other_scheme["scheme_id"] == "S2"


def test_llm_may_classify_only_verbatim_source_phrases():
    class FakeLLM:
        def generate(self, prompt, max_tokens=512):
            return '[{"description":"Proof of residence","status":"mandatory"},' \
                '{"description":"Income Certificate","status":"mandatory"}]'

    agent = DocumentValidationAgent(llm=FakeLLM())
    docs = agent.get_required_documents("SCHEME_LLM", "Proof of residence")
    entry = next(iter(docs.values()))
    assert entry["requirement_status"] == "mandatory"
    assert len(docs) == 1


def test_malformed_llm_output_leaves_requirement_unclassified():
    class FakeLLM:
        def generate(self, prompt, max_tokens=512):
            return "not json"

    agent = DocumentValidationAgent(llm=FakeLLM())
    rules = agent.extract_required_documents("SCHEME_BAD_LLM", "Proof of residence")
    assert rules["requirements_status"] == "partial"
    assert next(iter(rules["required_documents"].values()))["requirement_status"] == "unclassified"


def test_conditional_requirement_does_not_make_validation_look_complete():
    agent = DocumentValidationAgent(llm=None)
    agent.get_required_documents("SCHEME_UNKNOWN_STATUS", "Caste Certificate if applicable")
    status = agent.get_document_validation_status("SCHEME_UNKNOWN_STATUS")
    assert status["final_document_status"] == "UNKNOWN"
