# Seriyali kitoblar rejasi — Qaroqchilar Oroli (2 va 3-qism)

Holat: **bajarildi**. Kod, matn va rasmlar joyida; commit/push qilindi.

## Nima qilindi

- `Story` modeliga `series` maydoni qo‘shildi (`src/content/types.ts`).
- `{ism}` tokenini bola ismiga almashtirish va seriyadagi keyingi qismga o‘tish
  (`personalize`, `nextStoryOf`) — `src/content/stories.ts`.
- O‘quvchi sahifasida: matn, alt va ovozli o‘qish bolaning ismiga moslashadi;
  yuqori chap burchakda bola avatari va ismi ko‘rinadi
  (`src/features/reader/ReaderPage.tsx`).
- Savol-javob sahifasida savol, variant va izoh ichidagi `{ism}` almashtiriladi
  (`src/features/quiz/QuizPage.tsx`).
- Kitob sahifasida seriya qatori: «Qaroqchilar Oroli · 2-qism / 3».
- `library.json`:
  - 1-qism: matn, alt va savollar `Ali` → `{ism}`; sarlavhaga «(1-qism)».
  - 2-qism: **Tumanli Qoya Siri (2-qism)** — 15 bet, 5 savol.
  - 3-qism: **Xazinaning Yuragi (3-qism)** — 15 bet, 5 savol.
  - Har ikkisi Premium, 19 000 so‘m, 7–11 yosh.

## Rasm natijasi (B yo‘l, qo‘lda ishlov bilan)

- 11 ta rasm tayyor: 2 muqova + 9 sahna, `public/art` ichida.
- Har bir rasm qog‘oz donasi, iliq rang grade va yumshoq vinyetka bilan
  qayta ishlangan; o‘lchamlar: sahnalar 1024×1024 WebP (~215–250 KB),
  muqovalar 720×1080 JPG (~220 KB).
- QA: har rasmda bitta bola, tabiiy qo‘llar/yuzlar, ortiqcha detalsiz;
  uchta kalit teshigi (sandiq), uch kalitli eshik, kutubxona-kema,
  fonarli xayrlashuv alohida tekshirildi.
- `{ism}` moslashuvi va avatar o‘quvchi, kitob va savol sahifalarida
  brauzerda tekshirildi (1440 va 390 px, gorizontal scroll yo‘q).
- Ochiq risk: AI asosidagi rasmning «inson chizgan»ligiga 100% kafolat
  yo‘q. Agar talab qat’iy bo‘lsa, A yo‘l — professional illyustrator
  bilan almashtirish. Fayl nomlari va sahifa xaritasi o‘zgarmaydi.

## Rasm talabi: «sun’iy intellekt sezilmasin»

Ochiq gap: AI bilan yaratilgan rasmning «AI emasligi»ga 100% kafolat berib
bo‘lmaydi. Ikki yo‘l bor:

### A yo‘l — professional illyustrator (tavsiya)

- 11 ta rasm (2 muqova + 9 sahna) buyurtma qilinadi.
- Afzalligi: tabiiy qo‘l chizig‘i, izchil anatomiya, mualliflik huquqi aniq,
  AI belgilari umuman bo‘lmaydi.
- Kerak: uslub namunasi (mavjud pirat rasmlari), personajlar tavsifi, bet-bet
  syujet ro‘yxati (quyida), o‘lcham va format talabi.
- Vaqt: odatda 2–4 hafta; byudjet illyustrator bilan kelishiladi.

### B yo‘l — AI + qo‘lda ishlov (agar illyustrator bo‘lmasa)

- Avval qalam eskiz/thumbnaillar, keyin AI faqat tekstura va yorug‘lik uchun.
- Har bir rasm qo‘lda retush: qo‘llar, yuzlar, simmetriya, ortiqcha silliqlik,
  takroriy detallar, matn/ramz xatolari tuzatiladi.
- Qog‘oz donasi, akvarel chegaralari, cho‘tka izlari va notekis chiziqlar
  qo‘shiladi; ranglar qo‘lda grade qilinadi.
- Har rasm 2–3 marta qayta ishlanadi; yakunda inson ko‘zi bilan QA.
- Kamchilik: vaqt tejamkor emas va baribir kichik nomuvofiqlik qolishi mumkin.

**Tavsiya:** A yo‘l. Agar byudjet/vaqt cheklangan bo‘lsa, faqat B yo‘l va
albatta qo‘lda retush bilan.

## Rasm texnik spetsifikatsiyasi

- Sahna rasmlari: kvadrat, yakunda 1024×1024 WebP (sifat ~82), fayl < 250 KB.
- Muqovalar: 2:3 portret, yakunda 720×1080 JPG (sifat ~85).
- Uslub: mavjud `picture-pirate-*.webp` va `cover-qaroqchi-siri.jpg` bilan bir
  xil akvarel + gouache, iliq qog‘oz teksturasi, yumshoq chegaralar.
- Palitra: chuqur firuza dengiz, issiq sariq fonar, krem/oq yelkan, mis va
  oltin detallar, sovuq tuman uchun och kulrang-ko‘k.
- Personajlar:
  - bola: qora soch, krem ko‘ylak, qizil bo‘yinbog‘; yoshi 8–10;
  - arvoh qaroqchi: shaffof och ko‘k, mehribon yuz, oq soch-qalpoq;
  - toshbaqa: kichkina, do‘stona, chig‘anoqda yulduz naqshi.
- Taqiqlanadi: rasm ichida matn, harf, logotip, suv belgisi; ortiqcha porlash,
  «plastik» teri, bir xil yuzlar, g‘alati qo‘llar.

## Rasm ro‘yxati va sahifa xaritasi

### 2-qism — Tumanli Qoya Siri

Yangi:
1. `worlds/cover-tumanli-qoya.jpg` — muqova.
2. `picture-pirate-storm.webp` — bo‘ron (3-bet).
3. `picture-pirate-cliff.webp` — devga o‘xshash qoya (4-bet).
4. `picture-pirate-lighthouse.webp` — uch ramzli mayoq eshigi (6-bet).
5. `picture-pirate-pearl.webp` — ko‘k ko‘l va toshbaqa (9–10-bet).
6. `picture-pirate-bell.webp` — sandiq va mis qo‘ng‘iroq (12–13-bet).

Qayta ishlatiladi: `fog`, `island`, `riddle`, `cave`, `ghost`, `treasure`.

### 3-qism — Xazinaning Yuragi

Yangi:
1. `worlds/cover-xazina-yuraqi.jpg` — muqova.
2. `picture-pirate-star-bay.webp` — yulduz shaklidagi ko‘rfaz (2-bet).
3. `picture-pirate-echo-cave.webp` — aks-sado g‘ori va uch kalitli eshik (5–6-bet).
4. `picture-pirate-ship-library.webp` — suzuvchi kutubxona/xazina xonasi (7–9, 12-bet).
5. `picture-pirate-farewell.webp` — fonarli xayrlashuv (13–14-bet).

Qayta ishlatiladi: `ghost`, `island`, `cave`, `riddle`, `treasure`, `pearl`,
`storm`.

Hozir `/home/mukhammadmaqsud/Documents/Github/vibe_images/` ichida vaqtinchalik
8 ta AI eskiz bor (2 muqova + 6 sahna). Ular repo ichiga qo‘shilmagan va yakuniy
illyustratsiya sifatida ishlatilmaydi — faqat kompozitsiya/ mood uchun namuna.

## Qolgan ishlar tartibi

1. ~~Illyustrator bilan kelishish yoki B yo‘lni tanlash.~~ (B yo‘l tanlandi)
2. ~~Personaj varaqasi va sinov sahnalarini tasdiqlash.~~
3. ~~Qolgan rasmlarni tayyorlash va QA.~~
4. ~~Rasmlarni WebP/JPG ga optimallashtirib `public/art` ga joylash.~~
5. ~~Dev serverni qayta ishga tushirish.~~
6. ~~Brauzerda tekshirish: 1→2→3 qism, `{ism}` va avatar, savollar,
   mobil 390 px, gorizontal scroll yo‘qligi.~~
7. ~~`npm run typecheck`, `npx vitest run`, `python manage.py test core`.~~
8. ~~Commit va push.~~

## Eslatma

- Vaqtinchalik eskizlar repo tashqarisida (`../vibe_images/`) qoladi;
  ular repo ichiga qo‘shilmagan.