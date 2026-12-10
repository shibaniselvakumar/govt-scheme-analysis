# llm/local_llm.py

from gpt4all import GPT4All
import numpy as np
from pathlib import Path
import re
import threading
import time
from collections import Counter


class _HashingEmbedder:
    def __init__(self, dim: int = 384):
        self.dim = dim

    def encode(self, text: str, normalize_embeddings: bool = True):
        vec = np.zeros(self.dim, dtype=np.float32)
        tokens = re.findall(r"[a-z0-9]+", (text or "").lower())
        if not tokens:
            return vec

        counts = Counter(tokens)
        for token, count in counts.items():
            idx = hash(token) % self.dim
            vec[idx] += float(count)

        if normalize_embeddings:
            norm = np.linalg.norm(vec)
            if norm > 0:
                vec = vec / norm
        return vec


class LocalLLM:
    def __init__(self):

        models_dir = Path("../models")
        models_dir.mkdir(exist_ok=True)

        self.model = GPT4All(
            model_name="Phi-3.5-mini-instruct-Q4_K_M.gguf",
            model_path=models_dir,
            allow_download=False,
            n_ctx=2048,
        )

        # The GGUFs are used from a single Flask process. Queue model calls so
        # concurrent generation requests cannot interleave chat sessions.
        self._lock = threading.Lock()

        # The embedding model is only needed for retrieval. Load it on first
        # use so guidance generation on a memory-constrained machine does not
        # have to compete with an idle ~400 MB model.
        self._embedder = None
        self._embedder_lock = threading.Lock()

        # models_dir = Path("C:/Users/shibs/OneDrive/Desktop/Projects/CIP/models")
        # model_file = models_dir / "mistral-7b-instruct-v0.2.Q4_K_M.gguf"
        # self.model = GPT4All(
        #     model_name=str(model_file),  # Pass full path as string
        #     model_path=None,             # Set to None when using full path
        #     allow_download=False
        # )

    def _get_embedder(self):
        if self._embedder is not None:
            return self._embedder
        with self._embedder_lock:
            if self._embedder is None:
                try:
                    from sentence_transformers import SentenceTransformer

                    self._embedder = SentenceTransformer("sentence-transformers/all-mpnet-base-v2")
                except Exception:
                    self._embedder = _HashingEmbedder(dim=384)
        return self._embedder

    def generate(
        self,
        prompt: str,
        max_tokens: int = 256,
        timeout_seconds: float | None = None,
        stop_when=None,
        raw: bool = False,
    ) -> str:
        """Generate a completion with a bounded time budget.

        ``timeout_seconds`` and ``stop_when`` are enforced through the token
        callback so a slow CPU run can never hold a request hostage: generation
        stops and the partial text is returned for the caller to parse.

        ``raw=True`` skips the chat template so the caller can pre-fill the
        start of the answer (used to lock guidance output to a fixed shape).
        """
        chunks: list[str] = []
        started = time.monotonic()

        def _collect(_token_id, response):
            chunks.append(response)
            if timeout_seconds is not None and time.monotonic() - started >= timeout_seconds:
                return False
            if stop_when is not None:
                try:
                    if stop_when("".join(chunks)):
                        return False
                except Exception:
                    # A broken stop predicate must never abort generation.
                    return True
            return True

        def _run():
            self.model.generate(
                prompt,
                max_tokens=max_tokens,
                temp=0.1,
                n_batch=128,
                callback=_collect,
            )

        with self._lock:
            if raw:
                _run()
            else:
                with self.model.chat_session():
                    _run()
        return "".join(chunks)

    def get_embedding(self, text: str) -> np.ndarray:
        return self._get_embedder().encode(text, normalize_embeddings=True)
    