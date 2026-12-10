"""Curated instructions for obtaining commonly requested Indian documents.

This module contains procedural guidance only. It never asserts whether a
document is required or whether a citizen is eligible; those decisions stay
with the scheme's backend rules and the document validation agent.
"""

from __future__ import annotations

import re

# Each entry: (match tokens, short label, acquisition instructions).
# Matching is intentionally broad because the same document appears under
# several names in the scheme corpus (for example "Aadhar Card").
_ACQUISITION_GUIDES = (
    (
        ("aadhaar", "aadhar", "unique identification"),
        "Aadhaar Card",
        "If you are already enrolled, download e-Aadhaar from uidai.gov.in or the mAadhaar app. Otherwise book an appointment at the nearest Aadhaar Seva Kendra and carry an identity proof and an address proof for enrolment.",
    ),
    (
        ("income certificate", "income proof", "proof of income"),
        "Income Certificate",
        "Apply through your state e-District portal, a Seva Kendra / CSC, or the Tehsil / Taluk revenue office. Carry identity proof, residence proof and recent income proof; certificates are usually valid for six to twelve months, so confirm the validity period the scheme accepts.",
    ),
    (
        ("ration card", "ration"),
        "Ration Card",
        "Apply through your state Food and Civil Supplies department or e-District portal. For an existing card, a copy is available from the fair-price shop or the designated ration-card office; for corrections or a duplicate, use the same office or portal.",
    ),
    (
        ("caste certificate", "community certificate", "caste"),
        "Caste / Community Certificate",
        "Apply at the Tehsil / Taluk revenue office or your state e-District portal. Carry identity proof, residence proof and any existing community record; SC/ST/OBC categories may need the prescribed state form.",
    ),
    (
        ("residence certificate", "residence proof", "resident proof", "domicile", "nativity", "address proof"),
        "Residence / Domicile Certificate",
        "Apply at the Tehsil / Taluk revenue office or your state e-District portal. Carry identity proof and evidence of continuous residence such as a ration card, utility bill, rent agreement or voter record.",
    ),
    (
        ("birth certificate", "age proof", "proof of age"),
        "Birth Certificate",
        "Request a certified copy from the municipal corporation or Gram Panchayat birth-and-death registrar where the birth was registered. If it was not registered, ask the same office about late registration and the documents they accept.",
    ),
    (
        ("bank passbook", "bank account", "bank statement", "passbook"),
        "Bank Passbook / Account Proof",
        "Ask your bank branch for a passbook or account statement, or download it from net banking. The first page showing the account holder name, account number and IFSC code is usually what schemes require.",
    ),
    (
        ("pan card", "permanent account number", "pan "),
        "PAN Card",
        "Apply or download a copy through the Income Tax e-filing portal, NSDL or UTIITSL. Keep the name and date of birth exactly as they appear on your other identity documents.",
    ),
    (
        ("voter", "electoral"),
        "Voter / Electoral Photo Identity Card",
        "Download the digital voter card from the Election Commission of India voter portal, or contact your Booth Level Officer / local electoral registration office for a copy or correction.",
    ),
    (
        ("death certificate",),
        "Death Certificate",
        "Request a certified copy from the municipal corporation or Gram Panchayat registrar where the death was registered. The hospital's medical certificate and the informant's identity proof are normally needed.",
    ),
    (
        ("disability certificate", "medical board"),
        "Disability Certificate",
        "Apply through the District Medical Board or the notified government hospital. Carry identity proof, recent clinical records and photographs as required by the state authority.",
    ),
    (
        ("land ownership", "land document", "land record", "lease deed", "registered land", "property document", "field measurement"),
        "Land Ownership / Lease Document",
        "Obtain the registered sale deed, lease deed or land record from the Sub-Registrar's office or your state land-records portal. A recent encumbrance certificate or survey record may also be requested by the scheme.",
    ),
    (
        ("marriage certificate", "marriage proof"),
        "Marriage Certificate",
        "Apply at the municipal corporation or the registrar of marriages where the marriage was registered. Carry identity proof, photographs and the witnesses/records the registrar requires.",
    ),
    (
        ("self declaration", "affidavit", "undertaking", "declaration"),
        "Self-declaration / Affidavit",
        "Use the form prescribed by the scheme and sign it before the designated authority or a notary if the instructions require attestation. Keep the stamp-paper value and wording exactly as the scheme specifies.",
    ),
    (
        ("loan sanction", "sanction letter"),
        "Loan Sanction Letter",
        "Request the sanction or disbursement letter from the bank or financial institution that approved the loan. It should show the borrower name, sanctioned amount and the purpose of the loan.",
    ),
    (
        ("project report", "project proposal"),
        "Project Report",
        "Prepare the project report in the format the scheme or financing institution requires, covering the activity, costs, means of finance and expected outcomes. A chartered accountant or the relevant department can help finalise it.",
    ),
    (
        ("no objection", "noc"),
        "No Objection Certificate",
        "Request the NOC from the authority named in the scheme's instructions, such as the pollution control board, fire service or local body. Apply with the project details and the fee or undertaking that authority requires.",
    ),
    (
        ("udyam", "uam", "entrepreneurs memorandum", "registration certificate", "labour card", "worker registration"),
        "Registration Certificate",
        "Apply through the registration portal or department named by the scheme, such as the Udyam portal for enterprises or the state labour department for worker registration. Keep the registration number and a recent certificate copy ready.",
    ),
    (
        ("marksheet", "mark sheet", "educational certificate", "academic record", "bonafide", "school certificate"),
        "Educational Certificate / Marksheet",
        "Collect the certificate or marksheet from the school, college or examination board that issued it. If it is lost, apply to the same board or institution for a duplicate or a verified copy.",
    ),
    (
        ("photograph", "photo"),
        "Passport-size Photograph",
        "Get a recent passport-size photograph from a photo studio in the size and background colour the scheme specifies. Keep both a print and a digital copy.",
    ),
)


def _normalize(value: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def acquisition_steps_for(document_key: str, description: str | None = None) -> str:
    """Return one actionable acquisition step for a required document."""
    display = (description or document_key or "Required document").strip()
    haystack = _normalize(f"{document_key} {description or ''}")
    for tokens, _label, instructions in _ACQUISITION_GUIDES:
        if any(token in haystack for token in tokens):
            return f"{display}: {instructions}"
    return (
        f"{display}: Check the scheme's official document checklist and apply through the "
        "responsible department or the scheme's application portal to obtain this document."
    )
