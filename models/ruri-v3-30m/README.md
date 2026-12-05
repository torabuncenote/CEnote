# ruri-v3-30m（ナレッジの意味検索のモデル）

- 元：名古屋大学 cl-nagoya「ruri-v3-30m」（Apache License 2.0）https://huggingface.co/cl-nagoya/ruri-v3-30m
- `onnx/model_quantized.onnx` は onnx-community が ONNX 形式・8bit に変換したもの https://huggingface.co/onnx-community/ruri-v3-30m-ONNX
- トークナイザーの設定（tokenizer*.json・special_tokens_map.json・config.json）は元のリポジトリから取得
- 入れ替えたら kb.js の `KB_VEC_VER` を上げる（意味の数値を全部作り直すため）
