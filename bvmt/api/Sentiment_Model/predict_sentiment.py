import sys
import json
import re
import unicodedata
import os
import numpy as np

# Suppress TensorFlow & Hugging Face verbose logging
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '3'
os.environ['TRANSFORMERS_VERBOSITY'] = 'error'
os.environ['TF_ENABLE_ONEDNN_OPTS'] = '0'

# Ensure UTF-8 output on Windows
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8')

_model = None
_tokenizer = None
_transformer = None

def get_resources():
    global _model, _tokenizer, _transformer
    if _model is not None:
        return _model, _tokenizer, _transformer

    import keras
    import torch
    from transformers import CamembertTokenizer, CamembertModel

    model_dir = os.path.dirname(os.path.abspath(__file__))
    model_path = os.path.join(model_dir, 'lstm.keras')

    # Load Keras LSTM model directly
    _model = keras.models.load_model(model_path, compile=False)

    # Load CamemBERT tokenizer and transformer model
    _tokenizer = CamembertTokenizer.from_pretrained('camembert-base')
    _transformer = CamembertModel.from_pretrained('camembert-base')
    _transformer.eval()

    return _model, _tokenizer, _transformer

def normalize_text(text: str) -> str:
    if not text:
        return ""
    text = unicodedata.normalize('NFKC', text)
    text = re.sub(r'https?://\S+|www\.\S+', '', text)
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def embed_texts(texts, tokenizer, transformer, max_length=64):
    import torch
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
    labels = np.ones(len(scores), dtype=int)  # 1 = neutral
    labels[scores < 0] = 0                 # 0 = negative (< 0.30)
    labels[scores > 0.60] = 2                 # 2 = positive (> 0.60)
    return labels

def predict_sentiment_lstm(text: str, stock_name: str = "N/A"):
    clean = normalize_text(text)
    if not clean:
        return {
            "status": "error",
            "message": "Texte vide"
        }

    try:
        model, tokenizer, transformer = get_resources()
        emb = embed_texts([clean], tokenizer, transformer, max_length=64)
        raw_score = float(model.predict(emb, verbose=0).flatten()[0])
        label_idx = int(score_to_label(np.array([raw_score]))[0])
        label = ["negative", "neutral", "positive"][label_idx]

        # Calculate confidence metric from raw model score distance from thresholds
        if label == "positive":
            confidence = min(99.0, max(75.0, 70.0 + (raw_score - 0.60) * 60.0))
        elif label == "negative":
            confidence = min(99.0, max(75.0, 70.0 + (0.30 - raw_score) * 60.0))
        else:
            confidence = min(95.0, max(70.0, 85.0 - abs(raw_score - 0.45) * 40.0))

        confidence = round(float(confidence), 1)

        # Market impact estimation
        if label == "positive":
            impact = "Fortement Haussier (+2.5% à +5.0%)" if raw_score > 0.75 else "Modérément Haussier (+1.0% à +2.5%)"
            action = "Achat Fort / Renforcement" if raw_score > 0.75 else "Accumuler sur repli"
            rec = f"Le modèle Deep Learning (LSTM + CamemBERT) détecte des signaux fondamentalement favorables pour {stock_name}. Recommandation : {action}."
        elif label == "negative":
            impact = "Fortement Baissier (-2.5% à -5.0%)" if raw_score < 0.15 else "Modérément Baissier (-1.0% à -2.5%)"
            action = "Prudence / Allègement tactique"
            rec = f"Le modèle Deep Learning identifie des facteurs de risque et pressions négatives sur {stock_name}. Recommandation : {action}."
        else:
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
            "confidence": confidence,
            "impact": impact,
            "action": action,
            "recommendation": rec,
            "key_drivers": key_drivers
        }
    except Exception as e:
        return {
            "status": "error",
            "message": str(e)
        }

if __name__ == "__main__":
    if len(sys.argv) > 1:
        arg = sys.argv[1]
        if os.path.exists(arg):
            try:
                with open(arg, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                text = data.get("text", "")
                stock_name = data.get("stock_name", data.get("stock_id", "N/A"))
                res = predict_sentiment_lstm(text, stock_name)
                with open(arg + '.out.json', 'w', encoding='utf-8') as f:
                    json.dump(res, f, ensure_ascii=False)
                print(json.dumps(res, ensure_ascii=False))
                sys.exit(0)
            except Exception as e:
                err_res = {"status": "error", "message": str(e)}
                with open(arg + '.out.json', 'w', encoding='utf-8') as f:
                    json.dump(err_res, f, ensure_ascii=False)
                print(json.dumps(err_res, ensure_ascii=False))
                sys.exit(1)
        else:
            text = arg
            stock_name = sys.argv[2] if len(sys.argv) > 2 else "N/A"
            print(json.dumps(predict_sentiment_lstm(text, stock_name), ensure_ascii=False))
            sys.exit(0)

    # CLI test execution
    sample_headlines = [
        ("Amen Bank dégage un bénéfice net de 248 millions de dinars", "AB"),
        ("La banque annonce une provision exceptionnelle pour créances douteuses", "BIAT"),
        ("L'assemblée générale ordinaire se tiendra le 20 août prochain", "BNA"),
    ]
    for t, ticker in sample_headlines:
        print(json.dumps(predict_sentiment_lstm(t, ticker), ensure_ascii=False, indent=2))
