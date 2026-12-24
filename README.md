# Bloom Planner: 部署包

呢個 folder 就係成個網站(靜態,冇 build step)。資料只存喺用家自己部機。

內容:index.html、manifest.webmanifest、sw.js、apple-touch-icon.png(iPhone 主畫面 icon)、icon-192/512.png

## 最快部署(揀一個)
**A. Netlify Drop**:去 app.netlify.com/drop,將成個 `bloom-planner-site` folder 拖入去,即刻有網址。Site settings 可以改名同加自己嘅網域。
**B. Vercel**(同 English Hub 一樣):folder push 去 GitHub → Vercel Import → Framework 揀 Other,Build Command 留空。
**C. GitHub Pages / Cloudflare Pages**:上傳 folder 就得。

## 裝落 iPhone 主畫面
1. 用 **Safari** 打開網址(唔好用 Instagram、Line 等內置瀏覽器)。
2. 分享 → 加入主畫面。個 icon 就係 apple-touch-icon.png,名叫 Bloom Planner。
3. 之後由主畫面 icon 打開。
改 icon 之後要刪走舊嘅主畫面 icon 再加過,iPhone 會記住舊 icon。

## 注意
- 相片牆圖片仍然連去 allinoneplanner2027.my.canva.site/_assets/。個 Canva 網站要保持發佈,否則相片牆變色塊(用家仍然可以自己加相)。
- 網址一換,本機資料就唔會跟住過去。舊資料要喺舊網址 Settings 下載備份,再喺新網址 Restore。
- 已移除 Canva 專用 script(`__codeletBootstrap__` 同四個 `/_sdk/`),App 本身功能冇改。
