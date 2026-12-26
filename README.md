# Bloom Planner:部署包(密碼頁 + 同步碼)

靜態網站,冇 build step。資料預設只存喺用家自己部機;開咗同步碼先會有加密雲端複本。

## 檔案
- `index.html`:你最新嘅版面設計(已移除 Canva 專用嘅 script)
- `gate.js` / `gate-config.js`:密碼頁(只存雜湊)
- `sync.js` / `sync-config.js` / `supabase-sync.sql`:同步碼
- `manifest.webmanifest` / `sw.js` / `apple-touch-icon.png` / `icon-192.png` / `icon-512.png`:主畫面 icon 同離線
- `../set-password.html`:想換密碼先用(放喺 folder 外面,唔好發佈)

## A. 部署(約 5 分鐘)
1. Netlify:第一次用 app.netlify.com/drop,將成個 `bloom-planner-site` folder 拖入去。之後更新,入返嗰個 site 嘅 Deploys 頁拖入去,唔好再用 drop 頁(會開新網址)。
   Vercel / GitHub Pages / Cloudflare Pages 都得,Framework 揀 Other,Build Command 留空。
2. 用 Safari 開個網址 → 分享 → 加入主畫面。
   已經加過主畫面嘅,要先刪走舊 icon 再加。

## B. 開啟同步碼(約 10 分鐘,唔做就保持純本機)
1. supabase.com 開一個**新**project(唔好同 English Hub 共用)。
2. 左邊 SQL Editor → New query → 貼上 `supabase-sync.sql` 全部內容 → Run。見到 Success 就得。
3. Project Settings → API:複製 **Project URL** 同 **anon / publishable key**,貼入 `sync-config.js`:
   ```js
   window.BLOOM_SYNC = { url: "https://xxxx.supabase.co", key: "你嘅 key" };
   ```
   (只用 anon / publishable key。**唔好用 service_role key**。)
4. 重新發佈。Settings 頁頂部會出現「Sync across devices」。
5. 測試:手機撳 Turn on sync → 抄低個碼 → 撳「I have saved my code」。電腦開同一個網址 → Settings → 「I already have a code」→ 輸入。兩邊加啲嘢,確認互相出現。

## 同步碼點運作
- 碼係 16 個字(例如 `K7M2-9QXA-…`),最尾一個字係檢查碼,打錯一個字會即刻提示。
- 碼只留喺用家部機。個 planner 先喺手機上用碼加密,先至上載。Supabase 只儲存一串鎖住嘅亂碼,你(賣家)同 Supabase 都讀唔到內容。
- 沒有登入戶口。知道碼就等於有鎖匙,所以叫買家抄低同保密。
- 碼唔見咗,雲端複本**無法**還原(你都幫唔到)。各部機本身嘅 planner 仍然在。
- 兩部機同時改:儲存前會偵測,彈出「用另一部機版本 / 保留呢部機」。
- 相片牆同相片放喺另一份,冇改相片就唔會重複上傳。
- Settings 有「Delete my cloud copy」,用家可以自己刪走雲端複本。

## 你要知道
- Supabase 免費計劃:一個星期內太少活動會被自動暫停,要入 dashboard 撳 Resume project。付費計劃唔會被暫停。有買家日常使用嘅話通常會保持活躍。
- 沒有登入,所以任何人都可以呼叫同步功能。內容係加密嘅,而且每個戶口嘅位置係由長碼計出嚟,估唔到。主要風險係有人亂傳垃圾資料霸佔空間:每份上限 12 MB。建議喺 Supabase dashboard 偶然睇下 Database 用量。
- 每部機嘅瀏覽器儲存上限約 5 MB,相片唔好太多。

## 給買家嘅說明(可直接貼入產品說明)
> 你嘅 planner 預設只存喺你自己部機,冇人睇到。想喺多部裝置用,去 Settings → Sync across devices → Turn on sync,抄低你嘅同步碼。喺第二部裝置打開 planner,揀「I already have a code」輸入就得。你嘅內容會先喺你部機加密再上載,連 planner 設計者都睇唔到。請妥善保存同步碼,唔見咗就無法還原雲端複本。

## 密碼頁
- 打開網址先要輸入密碼,同一部機會記住。
- 換密碼:開 `set-password.html`,輸入新密碼,將結果貼入 `gate-config.js`,再發佈。之前入過嘅人會被要求輸入新密碼。
- 取消密碼頁:將 `gate-config.js` 清空。
- 限制:呢個只係「大門」,識睇原始碼嘅人可以繞過,擋到一般轉發連結。

## 其他
- 相片牆圖片仍然連去 allinoneplanner2027.my.canva.site/_assets/。Canva 網站要保持發佈,否則相片牆變色塊。
- 網址一換,本機資料唔會跟過去。舊網址 Settings 嘅「Backup & move devices」按「Download backup file」下載備份檔,新網址同一位置用「Restore from file」還原。
