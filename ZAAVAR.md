# NextVoice: ажиллуулах заавар

## 1. Компьютер дээрээ турших
1. https://nodejs.org сайтаас Node.js (LTS) суулгана.
2. https://aistudio.google.com/apikey хуудаснаас Gemini API түлхүүр авна.
3. `start.bat` дээр хоёр дарна. Notepad нээгдэхэд `GEMINI_API_KEY=` гэсний ард түлхүүрээ тавиад хадгалж, хаана.
4. Хөтөч дээр http://localhost:8787 нээгдэнэ. Хуудас хоосон бол нэг дахин ачаална.

Түлхүүрээ чатад, зурагт, GitHub-д бүү оруулаарай. `.env` файл GitHub руу орохгүйгээр тохируулагдсан.
`start.bat`-ын хар цонхыг хаавал сайт зогсоно.

## 2. Интернэтэд тавих (Render)
1. Zip-ийг шинээр задална. `.env` файлтай хавтсыг GitHub руу бүү оруулаарай: вэбээр чирж оруулахад `.gitignore` үйлчлэхгүй.
2. GitHub дээр **Private** repository үүсгээд `zarlan` хавтас доторх бүх файлыг чирж оруулна.
3. Render дээр New, Blueprint сонгоод repository-гоо холбоно.
4. Асуухад `ELEVENLABS_API_KEY` (дуу), `GEMINI_API_KEY` (зохиол), `ACCESS_CODE` гурван утгаа оруулна. `ACCESS_CODE` бол өөрөө зохиосон урт код.
   ElevenLabs түлхүүрт Text to Speech, Speech to Text = Access, Voices = Read эрх өгнө.
5. Сайт нээгдмэгц Студи хуудасны "Хандах код" дээр тэр кодоо оруулна.

Netlify дээр ч ажиллана (`netlify.toml` бэлэн).
Google AI Studio дээр зардлын хязгаар бас тавиарай.

## 3. Юуг хаанаас өөрчлөх вэ
- Хоолой: ElevenLabs-ийн My Voices-д нэмсэн хоолой студид өөрөө гарна.
- Зарын зохиолын дүрэм: `lib/core.mjs`
- Өнгө, фонт: `public/style.css`
- Нүүр хуудас: `public/index.html`, студи: `public/studio.html`

- Хадмалын загвар: `public/burn.js`. Видео боловсруулалтад Mediabunny (MPL-2.0) сан ашигласан.

## 4. Нүүр хуудсанд жишээ дуу тавих
Студид үүсгэсэн MP3-аа `public/samples` хавтсанд яг ийм нэрээр хуулна: `buidan.mp3`, `kafe.mp3`, `surgalt.mp3`.
Файл байвал "Сонсох" товч өөрөө гарна. Байхгүй бол жишээ нь студид нээгдэнэ.

## 5. QPay-ээр багц зарах
- Багцын үнэ, эрхийн тоо: `lib/pay.mjs` дээрх `PACKS`. Үнэгүй хязгаар: `lib/quota.mjs`.
- Render-ийн Environment хэсэгт `DATABASE_URL`, `QPAY_CLIENT_ID`, `QPAY_CLIENT_SECRET`, `QPAY_INVOICE_CODE` оруулна. Бүгд бэлэн болмогц `PAYMENTS` = `on`.
- Худалдааг түр хаах бол `PAYMENTS` = `off`.
