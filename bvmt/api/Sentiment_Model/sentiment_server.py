import os
import sys
import json
import re
import unicodedata
import numpy as np
from http.server import HTTPServer, BaseHTTPRequestHandler

# Suppress logs
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '3'
os.environ['TRANSFORMERS_VERBOSITY'] = 'error'
os.environ['TF_ENABLE_ONEDNN_OPTS'] = '0'

print("Loading LSTM model and CamemBERT embeddings into memory...")
import keras
import torch
from transformers import CamembertTokenizer, CamembertModel

model_dir = os.path.dirname(os.path.abspath(__file__))
model_path = os.path.join(model_dir, 'lstm.keras')

# Pre-load LSTM model and CamemBERT once
model = keras.models.load_model(model_path, compile=False)
tokenizer = CamembertTokenizer.from_pretrained('camembert-base')
transformer = CamembertModel.from_pretrained('camembert-base')
transformer.eval()
print("Sentiment LSTM Model and CamemBERT preloaded successfully!")

def normalize_text(text: str) -> str:
    if not text:
        return ""
    text = unicodedata.normalize('NFKC', text)
    text = re.sub(r'https?://\S+|www\.\S+', '', text)
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def embed_texts(texts, max_length=64):
    inputs = tokenizer(
        texts,
        padding='max_length',
        max_length=max_length,
        truncation=True,
        return_tensors='pt'
    )
    with torch.no_grad():
        outputs = transformer(**inputs)
        return outputs.last_hidden_state.cpu().numpy()

def score_to_label(scores):
    scores = np.asarray(scores)
    labels = np.ones(len(scores), dtype=int)
    labels[scores < 0] = 0
    labels[scores > 0.50] = 2
    return labels

def predict_sentiment_lstm(text: str, stock_name: str = "N/A"):
    clean = normalize_text(text)
    if not clean:
        return {"status": "error", "message": "Texte vide"}

    emb = embed_texts([clean], max_length=64)
    raw_score = float(model.predict(emb, verbose=0).flatten()[0])
    label_idx = int(score_to_label(np.array([raw_score]))[0])
    label = ["negative", "neutral", "positive"][label_idx]

    if label == "positive":
        confidence = min(99.0, max(75.0, 70.0 + (raw_score - 0.60) * 60.0))
        impact = "Fortement Haussier (+2.5% à +5.0%)" if raw_score > 0.75 else "Modérément Haussier (+1.0% à +2.5%)"
        action = "Achat Fort / Renforcement" if raw_score > 0.75 else "Accumuler sur repli"
        rec = f"Le modèle Deep Learning (LSTM + CamemBERT) détecte des signaux fondamentalement favorables pour {stock_name}. Recommandation : {action}."
    elif label == "negative":
        confidence = min(99.0, max(75.0, 70.0 + (0.30 - raw_score) * 60.0))
        impact = "Fortement Baissier (-2.5% à -5.0%)" if raw_score < 0.15 else "Modérément Baissier (-1.0% à -2.5%)"
        action = "Prudence / Allègement tactique"
        rec = f"Le modèle Deep Learning identifie des facteurs de risque et pressions négatives sur {stock_name}. Recommandation : {action}."
    else:
        confidence = min(95.0, max(70.0, 85.0 - abs(raw_score - 0.45) * 40.0))
        impact = "Neutre / Stable (-0.5% à +0.5%)"
        action = "Conserver la position"
        rec = f"Information corporative sans catalyseur immédiat sur le cours de {stock_name}. Recommandation : {action}."

    words = re.findall(r'\b[A-Za-zÀ-ÿ]{4,}\b', clean.lower())
    key_drivers = words[:4]

    return {
        "status": "success",
        "model_type": "LSTM (CamemBERT-768 -> LSTM(32) -> LSTM(16) -> Dense)",
        "stock": stock_name,
        "text": clean,
        "sentiment_score": round(raw_score, 3),
        "sentiment_label": label,
        "confidence": round(float(confidence), 1),
        "impact": impact,
        "action": action,
        "recommendation": rec,
        "key_drivers": key_drivers
    }

class SentimentHandler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_GET(self):
        if self.path == '/health':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"status":"ok","model":"lstm.keras"}')
        else:
            self.send_response(404)
            self.end_headers()

    def do_POST(self):
        content_length = int(self.headers.get('Content-Length', 0))
        post_data = self.rfile.read(content_length).decode('utf-8')
        try:
            req = json.loads(post_data)
            text = req.get('text', '')
            stock = req.get('stock_name', req.get('stock_id', 'N/A'))
            res = predict_sentiment_lstm(text, stock)
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps(res, ensure_ascii=False).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"status": "error", "message": str(e)}).encode('utf-8'))

    def log_message(self, format, *args):
        pass

if __name__ == '__main__':
    port = 5001
    server = HTTPServer(('127.0.0.1', port), SentimentHandler)
    print(f"Sentiment Server running on http://127.0.0.1:{port}")
    server.serve_forever()
