# 金幣節拍器

像素風節拍器，可以和 YouTube 影片同步。六位角色會跟著速度散步、小跑、衝刺，每一拍收集一枚金幣或一個音符。

網站：https://sayuyu926.github.io/coin-metronome/

- `index.html`：頁面、節拍器、YouTube 同步、聲音分析、日夜和天氣設定
- `scene.js`：場景、光線、天氣、河流、金幣和音符
- `assets/chars/`：角色動畫，檔名是「角色 1–6、膚色 0–2、表情 0–1」。每格 128 × 128，由左到右是正面站姿、右側站姿、走 4 格、跑 4 格
- `assets/`：三個場景的底圖、貓和邊牧、音符字型

不需要安裝或編譯，放到任何靜態網站空間就能使用。

## 來源與授權

- 六位角色由網站作者提供，未經同意請勿另作他用
- 場景底圖和寵物以 Canva 的 AI 圖片功能產生
- 俐方體 11 號（`cubic11-OFL.txt`）和 Bravura 音樂字型（`assets/bravura-OFL.txt`）採 SIL OFL 授權
- 天氣資料來自 [Open-Meteo](https://open-meteo.com/)（CC BY 4.0）。只有開啟「天氣跟著真實世界」時才會查詢，使用自己的位置時會先取到約 10 公里的精度
