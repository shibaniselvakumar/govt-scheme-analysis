"""Structured evidence extraction and profile reconciliation helpers.

Extraction is deliberately conservative: values are emitted only when OCR text
contains an explicit field label. Confidence describes parser confidence, not
Tesseract's optical confidence.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timezone
from typing import Any


INDIAN_STATES = {
    "andhra pradesh": "Andhra Pradesh", "arunachal pradesh": "Arunachal Pradesh",
    "assam": "Assam", "bihar": "Bihar", "chhattisgarh": "Chhattisgarh",
    "goa": "Goa", "gujarat": "Gujarat", "haryana": "Haryana",
    "himachal pradesh": "Himachal Pradesh", "jharkhand": "Jharkhand",
    "karnataka": "Karnataka", "kerala": "Kerala", "madhya pradesh": "Madhya Pradesh",
    "maharashtra": "Maharashtra", "manipur": "Manipur", "meghalaya": "Meghalaya",
    "mizoram": "Mizoram", "nagaland": "Nagaland", "odisha": "Odisha",
    "orissa": "Odisha", "punjab": "Punjab", "rajasthan": "Rajasthan",
    "sikkim": "Sikkim", "tamil nadu": "Tamil Nadu", "telangana": "Telangana",
    "tripura": "Tripura", "uttar pradesh": "Uttar Pradesh", "uttarakhand": "Uttarakhand",
    "west bengal": "West Bengal", "andaman and nicobar islands": "Andaman and Nicobar Islands",
    "andaman & nicobar islands": "Andaman and Nicobar Islands", "chandigarh": "Chandigarh",
    "delhi": "Delhi", "new delhi": "Delhi", "nct of delhi": "Delhi",
    "jammu and kashmir": "Jammu and Kashmir", "jammu & kashmir": "Jammu and Kashmir",
    "ladakh": "Ladakh", "lakshadweep": "Lakshadweep", "puducherry": "Puducherry",
    "pondicherry": "Puducherry", "dadra and nagar haveli and daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
}

_DATE_PATTERNS = ("%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%Y-%m-%d", "%d/%m/%y", "%d-%m-%y")
_DOB_LABEL = re.compile(r"\b(?:date\s+of\s+birth|birth\s+date|dob)\b\s*[:\-]?\s*(\d{1,4}[./-]\d{1,2}[./-]\d{2,4})", re.I)
_AGE_LABEL = re.compile(r"\b(?:age|aged)\b\s*[:\-]?\s*(\d{1,3})\s*(?:years?|yrs?)?\b", re.I)
_INCOME_LABEL = re.compile(
    r"\b(?:(annual|yearly|monthly)\s+)?(?:family\s+)?income\b\s*(?:per\s+(?:annum|year|month))?\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)",
    re.I,
)
_STATE_LABEL = re.compile(r"\b(?:state|state\s+of\s+residence|residing\s+state)\b\s*[:\-]?\s*([a-z][a-z &]{1,48})", re.I)
_FINANCIAL_YEAR = re.compile(r"\bFY\s*((?:19|20)\d{2})\s*[-/]\s*(\d{2}|\d{4})\b", re.I)
_TABLE_PERSON = re.compile(r"^\s*(?:\d+\s+)?(?P<title>Mrs?\.?|Ms\.?|Miss|Master|Shri|Smt)\s+(?P<name>[A-Z][A-Z.]*)\b(?P<amounts>.*)$", re.I)
_TABLE_AMOUNT = re.compile(r"(?<![\w/])\d[\d,]*(?:\.\d{1,2})?(?!\d)")
_CERTIFICATE_DATE = re.compile(r"\bdate\s*[:\-]\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})", re.I)
MIN_EXTRACTION_CONFIDENCE = 0.70


def _timestamp(value: str | datetime | None = None) -> str:
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            dt = datetime.now(timezone.utc)
    else:
        dt = datetime.now(timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_date(value: Any) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if not isinstance(value, str):
        return None
    value = value.strip()
    for pattern in _DATE_PATTERNS:
        try:
            return datetime.strptime(value, pattern).date()
        except ValueError:
            pass
    return None


def age_on(dob: date, as_of: date) -> int:
    return as_of.year - dob.year - ((as_of.month, as_of.day) < (dob.month, dob.day))


def _certificate_date(text: str) -> dict[str, Any] | None:
    match = _CERTIFICATE_DATE.search(text or "")
    if not match:
        return None
    parsed = parse_date(match.group(1))
    if not parsed:
        return {"original_value": match.group(1), "normalized_value": None}
    return {"original_value": match.group(1), "normalized_value": parsed.isoformat()}


def _table_income_observations(text: str, *, document_type: str, source: str, timestamp: str) -> list[dict[str, Any]]:
    """Read a financial-year income table from OCR's row-wise text output."""
    lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
    fy_header_index = next((
        index for index, line in enumerate(lines)
        if len(_FINANCIAL_YEAR.findall(line)) >= 2 and "parent" in line.lower()
    ), None)
    if fy_header_index is None:
        # Some OCR layouts put the column headings on adjacent lines.
        fy_header_index = next((
            index for index, line in enumerate(lines)
            if len(_FINANCIAL_YEAR.findall(" ".join(lines[max(0, index - 2):index + 2]))) >= 2
            and "name of parents" in " ".join(lines[max(0, index - 2):index + 2]).lower()
        ), None)
    if fy_header_index is None:
        return []

    header_context = " ".join(lines[max(0, fy_header_index - 4):fy_header_index + 1])
    years = [match.group(0).upper().replace("FY ", "FY ") for match in _FINANCIAL_YEAR.finditer(header_context)]
    # Preserve first occurrence order when a multi-line header window overlaps.
    years = list(dict.fromkeys(years))
    if len(years) < 2 or "total amount" not in " ".join(lines[fy_header_index:fy_header_index + 6]).lower():
        return []

    full_text_lower = (text or "").lower()
    is_parent_certificate = "parent" in full_text_lower
    applicant_match = re.search(
        r"\bparents\s+of\s+(?P<title>miss|ms\.?|mr\.?|mrs\.?|master)\s+(?P<name>[a-z]+)",
        re.sub(r"\.{2,}", " ", text or ""), re.I,
    )
    applicant_name = None
    applicant_title = None
    if applicant_match:
        applicant_title = applicant_match.group("title").title()
        # OCR often puts the next line's prose immediately after a name/title
        # at a table boundary. Do not promote common prose words into a name.
        non_name_tokens = {"are", "having", "residing", "applicant", "and", "is", "was"}
        if applicant_match.group("name").lower() not in non_name_tokens:
            applicant_name = f"{applicant_title} {applicant_match.group('name').title()}"
    certificate_date = _certificate_date(text or "")
    observations: list[dict[str, Any]] = []
    table_people: list[str] = []

    def add_table_value(raw_value: str, *, scope: str, financial_year: str, matched_text: str,
                        person_name: str | None = None, relationship: str | None = None,
                        currency: str = "INR", included_people: list[str] | None = None) -> None:
        normalized = normalize_value("income", raw_value, unit="annual")
        observations.append({
            "attribute": "income",
            "original_value": raw_value,
            "normalized_value": normalized,
            "unit": "annual",
            "income_scope": scope,
            "person_name": person_name,
            "relationship": relationship or "unknown",
            "applicant_name": applicant_name,
            "applicant_title": applicant_title,
            "applicant_identity_status": "confirmed" if applicant_name else ("ambiguous" if applicant_title else "missing"),
            "financial_year": financial_year,
            "temporal_scope": "historical_financial_year",
            "certificate_date": certificate_date,
            "currency": currency,
            "included_people": included_people or [],
            "extraction_status": "confirmed" if normalized is not None else "invalid",
            "source": {"kind": "document_ocr", "document_type": document_type, "file_path": source, "matched_text": matched_text},
            "timestamp": timestamp,
            "confidence": 0.84,
        })

    for line in lines[fy_header_index + 1:]:
        if re.search(r"\btotal\s+amount\s+in\s+cad\b", line, re.I):
            continue
        amounts_tail = None
        scope = "unknown"
        person_name = None
        relationship = "unknown"
        if re.search(r"\btotal\s+amount\s+in\s+inr\b", line, re.I):
            amounts_tail = re.split(r"\btotal\s+amount\s+in\s+inr\b", line, maxsplit=1, flags=re.I)[-1]
            scope = "household_combined"
            relationship = "combined_family"
        else:
            person_match = _TABLE_PERSON.match(line)
            if person_match:
                person_name = f"{person_match.group('title').rstrip('.').title()} {person_match.group('name').rstrip('.').title()}"
                if person_name not in table_people:
                    table_people.append(person_name)
                amounts_tail = person_match.group("amounts")
                if is_parent_certificate:
                    scope = "parent_guardian"
                    title = person_match.group("title").lower().rstrip(".")
                    relationship = "father" if title == "mr" else "mother" if title == "mrs" else "parent"
        if amounts_tail is None:
            continue
        amounts = _TABLE_AMOUNT.findall(amounts_tail)
        if len(amounts) < len(years):
            continue
        amounts = amounts[:len(years)]
        for financial_year, raw_amount in zip(years, amounts):
            add_table_value(
                raw_amount, scope=scope, financial_year=financial_year,
                matched_text=line, person_name=person_name, relationship=relationship,
                included_people=table_people.copy() if scope == "household_combined" and is_parent_certificate else [],
            )
    return observations


def normalize_value(attribute: str, value: Any, *, unit: str | None = None, as_of: date | None = None) -> Any:
    """Normalize profile or extracted evidence to comparable canonical values.

    Income is canonicalized to INR per year. The profile's monthly_income is
    annualized; an explicitly monthly document amount is also annualized.
    """
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if attribute == "income":
        try:
            amount = float(str(value).replace(",", "").replace("₹", "").replace("Rs.", "").strip())
        except (TypeError, ValueError):
            return None
        if amount < 0:
            return None
        normalized_unit = (unit or "monthly").lower()
        return amount * 12 if normalized_unit in {"monthly", "month"} else amount
    if attribute in {"dob", "date_of_birth"}:
        parsed = parse_date(value)
        return parsed.isoformat() if parsed else None
    if attribute == "age":
        if isinstance(value, str) and parse_date(value):
            dob = parse_date(value)
            return age_on(dob, as_of or date.today())
        try:
            age = int(float(value))
            return age if 0 <= age <= 125 else None
        except (TypeError, ValueError):
            return None
    if attribute == "state":
        normalized = re.sub(r"\s+", " ", str(value).strip().lower().rstrip(".,;"))
        return INDIAN_STATES.get(normalized)
    return str(value).strip()


def extract_structured_evidence(ocr_text: str, *, document_type: str = "", source: str = "", extracted_at: str | datetime | None = None) -> list[dict[str, Any]]:
    """Extract explicitly labelled income, DOB/age, and state observations."""
    text = ocr_text or ""
    observed_at = _timestamp(extracted_at)
    candidates: list[dict[str, Any]] = []

    def add(attribute: str, raw: Any, *, confidence: float, unit: str | None = None, matched_text: str = "", metadata: dict[str, Any] | None = None) -> None:
        normalized = normalize_value(attribute, raw, unit=unit)
        candidate = {
            "attribute": attribute,
            "original_value": raw,
            "normalized_value": normalized,
            "extraction_status": "confirmed" if normalized is not None and confidence >= MIN_EXTRACTION_CONFIDENCE else ("invalid" if normalized is None else "low_confidence"),
            "unit": unit,
            "source": {"kind": "document_ocr", "document_type": document_type, "file_path": source, "matched_text": matched_text},
            "timestamp": observed_at,
            "confidence": confidence,
        }
        if metadata:
            candidate.update(metadata)
        candidates.append(candidate)

    table_income = _table_income_observations(
        text, document_type=document_type, source=source, timestamp=observed_at
    )
    candidates.extend(table_income)

    for match in _INCOME_LABEL.finditer(text):
        unit_label, raw_amount = match.groups()
        unit = "monthly" if (unit_label or "").lower() == "monthly" else "annual"
        # A generic amount on an income certificate is conventionally annual.
        if not unit_label and "income certificate" not in document_type.lower():
            unit = "monthly"
        line_start = text.rfind("\n", 0, match.start()) + 1
        line_end = text.find("\n", match.end())
        line = text[line_start:line_end if line_end >= 0 else len(text)]
        owner_context = line[:match.start() - line_start].lower()
        if re.search(r"\b(?:applicant(?:'s)?|personal)\b", owner_context):
            scope = "applicant_personal"
        elif re.search(r"\b(?:father|mother|parent|guardian|mr\.?\s+[a-z]|mrs\.?\s+[a-z])\b", line, re.I):
            scope = "parent_guardian"
        elif re.search(r"\b(?:family|household|total)\b", line, re.I):
            scope = "household_combined"
        else:
            scope = "unknown"
        certificate_date = _certificate_date(text)
        temporal_scope = "historical_certificate" if (
            certificate_date and certificate_date.get("normalized_value")
            and int(certificate_date["normalized_value"][:4]) < date.today().year
        ) else "not_stated"
        add("income", raw_amount, unit=unit, confidence=0.88, matched_text=match.group(0), metadata={
            "income_scope": scope,
            "person_name": None,
            "relationship": "applicant" if scope == "applicant_personal" else "unknown",
            "financial_year": None,
            "temporal_scope": temporal_scope,
            "certificate_date": certificate_date,
            "currency": "INR",
        })

    for match in _DOB_LABEL.finditer(text):
        dob = parse_date(match.group(1))
        if dob:
            add("dob", match.group(1), confidence=0.92, matched_text=match.group(0))
            add("age", age_on(dob, date.fromisoformat(observed_at[:10])), confidence=0.84, matched_text=match.group(0))
        else:
            add("dob", match.group(1), confidence=0.92, matched_text=match.group(0))

    for match in _AGE_LABEL.finditer(text):
        add("age", match.group(1), confidence=0.86, matched_text=match.group(0))

    for match in _STATE_LABEL.finditer(text):
        raw_state = match.group(1).splitlines()[0].strip()
        # Stop at trailing OCR labels or punctuation on the same line.
        raw_state = re.split(r"\s{2,}|\b(?:district|pin\s*code|pincode)\b", raw_state, maxsplit=1, flags=re.I)[0].strip(" ,.;:")
        normalized = normalize_value("state", raw_state)
        add("state", raw_state, confidence=0.84, matched_text=match.group(0))

    by_attribute: dict[tuple[Any, ...], list[dict[str, Any]]] = {}
    for candidate in candidates:
        if candidate["extraction_status"] == "confirmed":
            if candidate["attribute"] == "income":
                key = ("income", candidate.get("income_scope"), candidate.get("person_name"), candidate.get("financial_year"))
            else:
                key = (candidate["attribute"],)
            by_attribute.setdefault(key, []).append(candidate)
    for observations in by_attribute.values():
        distinct = {str(item["normalized_value"]).casefold() for item in observations}
        if len(distinct) > 1:
            for item in observations:
                item["extraction_status"] = "ambiguous"

    return candidates


def reconcile_profile_evidence(profile: dict[str, Any] | None, extracted: list[dict[str, Any]], *, evaluated_at: str | datetime | None = None) -> dict[str, Any]:
    """Compare profile declarations with extracted candidates without mutation."""
    profile = profile if isinstance(profile, dict) else {}
    timestamp = _timestamp(evaluated_at)
    as_of = date.fromisoformat(timestamp[:10])
    profile_dob = profile.get("dob") or profile.get("date_of_birth")
    profile_age = profile.get("age")
    if profile_age is None and profile_dob:
        parsed_profile_dob = parse_date(profile_dob)
        if parsed_profile_dob:
            profile_age = age_on(parsed_profile_dob, as_of)
    profile_sources = {
        "income": (profile.get("monthly_income"), "monthly"),
        "age": (profile_age, None),
        "dob": (profile_dob, None),
        "state": (profile.get("state"), None),
    }
    all_by_attribute: dict[str, list[dict[str, Any]]] = {}
    # A citizen response is an explicit confirmation of the current value. When
    # one exists it supersedes earlier OCR values for comparison purposes, while
    # the document observation stays in the append-only evidence history. The
    # most recent confirmation wins if the citizen revised it.
    clarification_by_attribute: dict[str, dict[str, Any]] = {}
    for observation in extracted:
        attribute = observation.get("attribute")
        all_by_attribute.setdefault(attribute, []).append(observation)
        if (
            observation.get("source", {}).get("kind") == "citizen_clarification"
            and attribute in {"income", "age", "dob", "state"}
            and observation.get("normalized_value") is not None
        ):
            previous = clarification_by_attribute.get(attribute)
            if previous is None or str(observation.get("timestamp", "")) >= str(previous.get("timestamp", "")):
                clarification_by_attribute[attribute] = observation
    best_by_attribute: dict[str, dict[str, Any]] = {}
    extraction_issues: dict[str, str] = {}
    used_clarification: set[str] = set()
    for attribute, observations in all_by_attribute.items():
        observations.sort(key=lambda item: float(item.get("confidence", 0)), reverse=True)
        clarification = clarification_by_attribute.get(attribute)
        if clarification:
            best_by_attribute[attribute] = clarification
            used_clarification.add(attribute)
            continue
        comparison_observations = observations
        if attribute == "income":
            comparison_observations = [
                item for item in observations
                if item.get("income_scope") == "applicant_personal"
                and not item.get("financial_year")
                and item.get("temporal_scope") not in {"historical_financial_year", "historical_certificate"}
            ]
            if not comparison_observations and observations:
                scopes = {item.get("income_scope", "unknown") for item in observations}
                years = sorted({item.get("financial_year") for item in observations if item.get("financial_year")})
                certificate_dates = sorted({
                    item.get("certificate_date", {}).get("normalized_value")
                    for item in observations
                    if isinstance(item.get("certificate_date"), dict) and item.get("certificate_date", {}).get("normalized_value")
                })
                reasons = []
                if scopes.intersection({"parent_guardian", "household_combined"}):
                    reasons.append("The extracted amounts belong to a parent/guardian or represent combined family income, not the applicant's personal income.")
                if years:
                    reasons.append(f"The extracted amount(s) are for financial year(s) {', '.join(years)} and are not assumed to represent current income.")
                if any(item.get("temporal_scope") == "historical_certificate" for item in observations):
                    reasons.append(f"The certificate is dated {', '.join(certificate_dates) or 'in a prior period'}; its income is not assumed to be current.")
                if any(item.get("extraction_status") == "ambiguous" for item in observations):
                    reasons.append("Multiple income values are ambiguous and require review.")
                if any(item.get("extraction_status") == "low_confidence" for item in observations):
                    reasons.append("The income extraction is below the confidence threshold and requires review.")
                if "unknown" in scopes or not reasons:
                    reasons.append("Income ownership or period is unspecified, so applicant-profile comparison is unsafe.")
                extraction_issues[attribute] = " ".join(reasons)
        usable = [
            item for item in comparison_observations
            if item.get("extraction_status", "confirmed") == "confirmed"
            and float(item.get("confidence", 0)) >= MIN_EXTRACTION_CONFIDENCE
            and item.get("normalized_value") is not None
        ]
        distinct = {str(item.get("normalized_value")).casefold() for item in usable}
        if len(distinct) > 1:
            extraction_issues[attribute] = "Multiple different high-confidence values were found."
        elif usable:
            best_by_attribute[attribute] = usable[0]
        elif observations and attribute not in extraction_issues:
            statuses = {item.get("extraction_status") for item in comparison_observations}
            if "ambiguous" in statuses:
                extraction_issues[attribute] = "The extracted value is ambiguous."
            elif "low_confidence" in statuses or any(float(item.get("confidence", 0)) < MIN_EXTRACTION_CONFIDENCE for item in observations):
                extraction_issues[attribute] = "The extracted value is below the confidence threshold."
            else:
                extraction_issues[attribute] = "The extracted value could not be normalized."
    # A document DOB can supply age for comparison when it has no explicit age field.
    if "age" not in best_by_attribute and "dob" in best_by_attribute:
        dob = parse_date(best_by_attribute["dob"].get("normalized_value"))
        if dob:
            best_by_attribute["age"] = {
                **best_by_attribute["dob"],
                "attribute": "age",
                "normalized_value": age_on(dob, as_of),
                "derived_from": "dob",
            }

    comparisons = []
    for attribute in ("income", "age", "dob", "state"):
        original, profile_unit = profile_sources[attribute]
        observation = best_by_attribute.get(attribute)
        display_observation = observation or (all_by_attribute.get(attribute) or [None])[0]
        profile_normalized = normalize_value(attribute, original, unit=profile_unit, as_of=as_of)
        extracted_normalized = observation.get("normalized_value") if observation else None
        if attribute == "age" and observation and observation.get("attribute") == "dob":
            dob = parse_date(observation.get("normalized_value"))
            extracted_normalized = age_on(dob, as_of) if dob else None
        if profile_normalized is None or extracted_normalized is None:
            status = "missing"
            reason = extraction_issues.get(attribute, "A comparable value is unavailable from the profile or document.")
        elif attribute == "income":
            tolerance = max(1200.0, abs(profile_normalized) * 0.01)
            difference = abs(profile_normalized - extracted_normalized)
            status = "consistent" if difference == 0 else ("benign" if difference <= tolerance else "conflicting")
            reason = f"Annualized income difference is INR {difference:.2f}; tolerance is INR {tolerance:.2f}."
        elif attribute == "age":
            difference = abs(profile_normalized - extracted_normalized)
            status = "consistent" if difference == 0 else ("benign" if difference == 1 else "conflicting")
            reason = f"Age difference is {difference} year(s); one year is allowed for birthday/document timing variation."
        else:
            status = "consistent" if str(profile_normalized).casefold() == str(extracted_normalized).casefold() else "conflicting"
            reason = "Normalized values match." if status == "consistent" else "Normalized values differ."
        profile_evidence = {
            "original_value": original,
            "normalized_value": profile_normalized,
            "unit": profile_unit,
            "source": {"kind": "citizen_profile", "field": {"income": "monthly_income", "dob": "dob/date_of_birth"}.get(attribute, attribute)},
            "timestamp": timestamp,
        }
        if attribute == "income":
            profile_evidence.update({"income_scope": "applicant_personal", "temporal_scope": "current_profile"})
        confirmed_by_citizen = attribute in used_clarification
        if confirmed_by_citizen:
            reason = f"{reason} Citizen confirmation supersedes earlier document values."
        comparisons.append({
            "attribute": attribute,
            "status": status,
            "profile_evidence": profile_evidence,
            "document_evidence": display_observation,
            "normalized_values": {"profile": profile_normalized, "document": extracted_normalized},
            "reason": reason,
            "confirmed_by_citizen": confirmed_by_citizen,
        })
    return {"evaluated_at": timestamp, "attributes": comparisons, "extracted_evidence": list(extracted)}


def legacy_rules_to_canonical(rules: dict[str, Any] | None) -> dict[str, Any] | None:
    """Translate supported legacy matrix fields to the evaluator's rule format."""
    if not isinstance(rules, dict) or not rules:
        return None
    converted = []
    for key, field, op in (("min_age", "age", "gte"), ("max_age", "age", "lte"), ("max_income", "monthly_income", "lte")):
        if rules.get(key) is not None:
            converted.append({"field": field, "op": op, "value": rules[key], "required": True})
    for key, field in (("state", "state"), ("gender", "gender"), ("occupation", "occupation")):
        value = rules.get(key)
        if value:
            converted.append({"field": field, "op": "in" if isinstance(value, list) else "eq", "value": value, "required": True})
    return {"rules": converted, "logic": "AND"} if converted else None


def assess_decision_relevance(reconciliation: dict[str, Any], profile: dict[str, Any] | None, schemes: list[dict[str, Any]]) -> dict[str, Any]:
    """Check whether a discrepancy changes an existing structured eligibility result.

    Classification remains in ``reconciliation``. This function separately
    evaluates the original and extracted values with the existing rule evaluator.
    An unavailable or indeterminate assessment is marked for review, never
    treated as irrelevant.
    """
    from .rule_evaluator import evaluate_canonical_rules

    rule_attribute = {
        "age": "age", "dob": "dob", "date_of_birth": "dob", "birth_date": "dob",
        "state": "state", "annual_income": "income", "annual_income_inr": "income",
        "income": "income", "max_income": "income", "monthly_income": "income",
    }
    profile = dict(profile or {})
    results = []
    for scheme in schemes:
        scheme_id = str(scheme.get("scheme_id") or scheme.get("benchmark_id") or scheme.get("_id") or "")
        rules = scheme.get("canonical_rules")
        if not (isinstance(rules, dict) and isinstance(rules.get("rules"), list)):
            rules = legacy_rules_to_canonical(scheme.get("eligibility_rules") or scheme.get("rules"))
        if not (isinstance(rules, dict) and rules.get("rules")):
            results.append({"scheme_id": scheme_id, "assessment": "unavailable", "review_required": True, "explanation": "No usable structured eligibility rules are available."})
            continue

        relevant_attributes = []
        indeterminate_attributes = []
        applicable_attributes = {
            rule_attribute.get(str(rule.get("field", "")).lower())
            for rule in rules.get("rules", [])
        }
        for item in reconciliation.get("attributes", []):
            attribute = item.get("attribute")
            if attribute not in applicable_attributes:
                continue
            if item.get("status") == "missing":
                if item.get("document_evidence") is not None or item.get("profile_evidence", {}).get("normalized_value") is None:
                    indeterminate_attributes.append(attribute)
                continue
            if item.get("status") not in {"benign", "conflicting"}:
                continue
            values = item.get("normalized_values", {})
            profile_value = values.get("profile")
            document_value = values.get("document")
            if profile_value is None or document_value is None or profile_value == document_value:
                continue

            def scenario(value: Any) -> dict[str, Any]:
                candidate = dict(profile)
                if attribute == "income":
                    annual = float(value)
                    candidate.update({
                        "annual_income": annual,
                        "annual_income_inr": annual,
                        "income": annual,
                        "max_income": annual,
                        "monthly_income": annual / 12,
                    })
                elif attribute == "age":
                    candidate["age"] = value
                elif attribute == "state":
                    candidate["state"] = value
                elif attribute == "dob":
                    candidate.update({"dob": value, "date_of_birth": value, "birth_date": value})
                return candidate

            try:
                profile_decision, profile_detail = evaluate_canonical_rules(scenario(profile_value), rules, show_details=True)
                document_decision, document_detail = evaluate_canonical_rules(scenario(document_value), rules, show_details=True)
                if profile_decision != document_decision:
                    relevant_attributes.append(item.get("attribute"))
                elif profile_detail.get("unknown_fields") or document_detail.get("unknown_fields"):
                    indeterminate_attributes.append(item.get("attribute"))
            except Exception:
                indeterminate_attributes.append(item.get("attribute"))

        if relevant_attributes:
            results.append({"scheme_id": scheme_id, "assessment": "relevant", "review_required": True, "attributes": relevant_attributes, "explanation": "The profile and document values produce different eligibility decisions under the structured rules."})
        elif indeterminate_attributes:
            results.append({"scheme_id": scheme_id, "assessment": "indeterminate", "review_required": True, "attributes": sorted(set(indeterminate_attributes)), "explanation": "Eligibility impact could not be determined because rule evaluation has unknown fields."})
        else:
            results.append({"scheme_id": scheme_id, "assessment": "not_relevant", "review_required": False, "explanation": "The discrepancy does not change the evaluated eligibility decision under the structured rules."})

    affected = [result["scheme_id"] for result in results if result["assessment"] == "relevant"]
    review = [result["scheme_id"] for result in results if result["review_required"]]
    return {"schemes": results, "affected_scheme_ids": affected, "review_required_scheme_ids": review}
