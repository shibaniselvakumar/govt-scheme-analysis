# llm/local_llm.py

from gpt4all import GPT4All
import numpy as np
from pathlib import Path
import re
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
            allow_download=False  
        )

        # models_dir = Path("C:/Users/shibs/OneDrive/Desktop/Projects/CIP/models")
        # model_file = models_dir / "mistral-7b-instruct-v0.2.Q4_K_M.gguf"
        # self.model = GPT4All(
        #     model_name=str(model_file),  # Pass full path as string
        #     model_path=None,             # Set to None when using full path
        #     allow_download=False
        # )


        try:
            from sentence_transformers import SentenceTransformer

            self.embedder = SentenceTransformer("sentence-transformers/all-mpnet-base-v2")
        except Exception:
            self.embedder = _HashingEmbedder(dim=384)

    def generate(self, prompt: str, max_tokens: int = 256) -> str:
        with self.model.chat_session():
            return self.model.generate(prompt, max_tokens=max_tokens, temp=0.1)

    def get_embedding(self, text: str) -> np.ndarray:
        return self.embedder.encode(text, normalize_embeddings=True)
    