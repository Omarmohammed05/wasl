# وصل (Wasl)

أدوات عربية أولًا لأنظمة الكاشير المصرية. حزمتين، بدون أي اعتماديات وقت التشغيل.

| الحزمة | وظيفتها |
| --- | --- |
| [`wasl-escpos`](packages/escpos) | تطبع إيصالات عربية على طابعات ESC/POS الحرارية ٥٨ و٨٠ مم، مع معاينة ترسم نفس البايتات اللي هتتبعت. |
| [`wasl-eta`](packages/eta) | تبني وتتحقق وتوقّع وترسل الفاتورة الإلكترونية لمصلحة الضرائب المصرية (نسخة المستند ١.٠). |

English: [README.md](README.md)

![إيصال ٨٠ مم](docs/demo-80mm.png)

## المشكلة

العربي على الطابعة الحرارية بيتكسر في نفس التلات حاجات دايمًا: حروف مش متوصلة، سطر بيتقرا من الشمال لليمين، وأرقام بتطلع في الناحية الغلط. أغلب مكتبات ESC/POS بتتعامل مع العربي كأنه مشكلة كود بيج، لكنها مشكلة تشكيل واتجاه، والطابعة مش مضمون إنها بتحلها.

`wasl-escpos` بتشكّل العربي بنفسها، وترتبه بصريًا، وتقدر ترسم كل سطر صورة وتطبعه، فالنتيجة تبقى واحدة حتى على طابعة مفيهاش عربي في الفيرموير.

## التركيب

```bash
npm install wasl-escpos
npm install wasl-eta
```

Node ١٨ أو أحدث. الحزمتين ESM ومعاهم تعريفات TypeScript.

## إيصال عربي في عشر سطور

```ts
import { Receipt } from 'wasl-escpos';

const receipt = new Receipt({ width: 80, digits: 'latin' });

receipt.header('مطعم النيل');
receipt.text('فرع المهندسين — ت: 01097860960', { align: 'center' });
receipt.divider('=');
receipt.item('كشري كبير', 2, 45);
receipt.item('عصير مانجو', 1, 35);
receipt.divider('-');
receipt.total('الإجمالي', 125);
receipt.qr('https://invoicing.eta.gov.eg/receipt/8f14e45fceea167a');
receipt.cut();

await receipt.print({ host: '192.168.1.50' }); // طباعة خام على بورت 9100
```

لو عايز تشوف قبل ما تطبع:

```ts
import { writeFileSync } from 'node:fs';
writeFileSync('receipt.png', receipt.preview({ scale: 2 }));
```

أو من سطر الأوامر:

```bash
npx wasl demo --width 58 --out receipt.png
npx wasl render spec.json --out receipt.png
npx wasl print spec.json --host 192.168.1.50
npx wasl hex spec.json
```

## إيه اللي `wasl-escpos` بتعمله

- **التشكيل:** الحروف تتوصل لصورها الصح (منفصل، ابتدائي، وسط، نهائي)، مع لام-ألف وحركات مش بتقطع الوصل. الجداول متولّدة من ملفات يونيكود الرسمية (`UnicodeData.txt` و`ArabicShaping.txt`) مش مكتوبة بالإيد.
- **الاتجاه:** أساس RTL مع مقاطع لاتينية وأرقام بتحتفظ باتجاهها، أقواس معكوسة صح، والحركات بتفضل مع حرفها.
- **الأرقام:** عربية (٠١٢٣) أو لاتينية (0123)، للإيصال كله أو لسطر.
- **التنسيق:** أعمدة كل واحد بمحاذاته، لف سطور من غير ما تضيّع كلمة، فواصل، هيدر، إجماليات.
- **مسارين للطباعة:** `arabic: 'raster'` بترسم النص صورة وتطبعه بـ`GS v 0` فالنتيجة واحدة على أي طابعة. `arabic: 'text'` بتبعت بايتات بكود بيج الطابعة (CP1256)، أسرع لكن التشكيل والاتجاه بيبقوا مسؤولية فيرموير الطابعة. `auto` بتختار الراستر أول ما يظهر عربي في أي سطر.
- **الأكواد:** QR (موديل ٢، نسخ ١-١٥، مستويات L/M/Q/H)، Code 128 (B وC)، Code 39، EAN-13، كلها متولّدة هنا مش من الطابعة.
- **الورق:** قطع، فتح الدرج، تغذية، وإمكانية إرسال بايتات خام.
- **المعاينة:** `preview()` بتعدّي البايتات على طابعة وهمية وترجع PNG: بلوكات الراستر بتتنسخ بكسل ببكسل، وأوامر النص بتترسم على شبكة ١٢×٢٤ زي خط الطابعة A. اللي تشوفه هو اللي هيتطبع.

## نص ولا راستر؟

| | `text` | `raster` |
| --- | --- | --- |
| السرعة | سريع، مئات البايتات | أبطأ، كيلوبايتات للسطر |
| صحة العربي | حسب فيرموير الطابعة | مضمونة من المكتبة |
| الكود بيج | CP1256 / CP864 / CP437 | مش مستخدمة |
| طابعة مفيهاش عربي | لا | أيوه |

لو مش عارف طابعات المحل، ابدأ بـ`raster`. لو الطابعات معروفة وبطبع عربي كويس، `text` أوفر.

## فاتورة إلكترونية

```ts
import { buildInvoice, signDocument, validateDocument, EtaClient } from 'wasl-eta';

const invoice = buildInvoice({
  issuer: {
    id: '10201020102',
    name: 'مطعم النيل',
    address: { branchId: '0', country: 'EG', governate: 'Giza', regionCity: 'Dokki', street: '15 Shahab St', buildingNumber: '15' },
  },
  receiver: { id: '20000000001', name: 'Walk-in customer', type: 'P' },
  taxpayerActivityCode: '5610',
  internalId: 'INV-1042',
  lines: [
    { description: 'كشري كبير', itemCode: 'EG-0001', quantity: 2, unitPrice: 45 },
    { description: 'عصير مانجو', itemCode: 'EG-0002', quantity: 1, unitPrice: 35, discount: 10 },
  ],
});

const issues = validateDocument(invoice);
if (issues.length > 0) throw new Error(JSON.stringify(issues));

// التوقيع بشهادة الختم الإلكتروني: HSM أو خدمة توقيع أو أي signer بيعمل CAdES-BES
const signed = await signDocument(invoice, { sign: async (digest) => signWithYourToken(digest) });

const client = new EtaClient({
  environment: 'preprod', // أو 'production'
  clientId: process.env.ETA_CLIENT_ID!,
  clientSecret: process.env.ETA_CLIENT_SECRET!,
});

const result = await client.submit([signed]);
const status = await client.getSubmission(result.submissionId);
```

اللي `wasl-eta` بتغطيه من وثائق ETA:

- **المستند:** حقول فاتورة ١.٠، والإجماليات محسوبة بقواعد التحقق بتاعة ETA (إجمالي السطر، الخصم، الصافي، ضريبة كل سطر، إجماليات الضرائب، والإجمالي بعد الخصم الإضافي).
- **الصيغة القانونية (canonical):** نفس خوارزمية "Document Serialization Approach": أسماء الحقول بحروف كبيرة، القيم بين علامات تنصيص زي ما هي، اسم المصفوفة بيتكرر قبل كل عنصر، ومن غير أي فواصل. المبالغ بتحتفظ بنصها بالظبط (`45.00000` تفضل `45.00000`) لأن النص ده هو اللي بيتوقّع.
- **التوقيع:** SHA-256 على الصيغة القانونية من غير بلوك `signatures`، بيتسلّم للـ`Signer` بتاعك وبيتحفظ base64 CAdES-BES. المكتبة نفسها مش بتمسك أي مفتاح خاص.
- **الإرسال:** `POST /api/v1/documentsubmissions` على سيرفر الفواتير، والتوكن من `POST /connect/token` على سيرفر الهوية (OAuth2 client credentials، و`onbehalfof` للوسطاء)، مع كاش لحد ما ينتهي.
- **القراءة:** حالة الإرسال، تفاصيل المستند، المستند المخزّن، وPDF اللي ETA بتولّده.
- **الأخطاء:** `EtaError` فيها كود الحالة، كود الخطأ بتاع ETA، التفاصيل، والرد الخام.

## التحقق: إيه اللي متجرّب وإيه اللي لأ

كل اللي تحت اتشغّل في CI على لينكس وماك وويندوز، Node ١٨/٢٠/٢٢.

متجرّب، والمقارنة مع مكتبة مرجعية مستقلة:

- **التشكيل** مطابق لـ`arabic_reshaper` في ٢١ جملة عربية، بما فيها لام-ألف بأشكال الألف الأربعة والحركات وسط الوصل.
- **الترتيب البصري** مطابق لـ`python-bidi` في نفس الجمل (الحركات بتتقارن لوحدها لأن وصل بتحافظ على الحركة مع حرفها).
- **مصفوفات QR** مطابقة لـ`python-qrcode` بايت ببايت في ٧ حالات، منها نص عربي ورمز نسخة ٧ فيه معلومات النسخة.
- **الباركود** مطابق لـ`python-barcode`: Code 128 بست B وC، وEAN-13 بالرقم التأكيدي.
- **مسار الراستر** بيتلف ويرجع من المعاينة بكسل ببكسل، وبايتات ESC/POS متأكدة على مستوى البايت (init، كود بيج، قطع، هيدر `GS v 0`).
- **مستندات ETA** متأكدة من قواعد الحساب في صفحة "Document validation rules"، والصيغة القانونية من صفحة "Document Serialization Approach"، والعميل متجرّب على سيرفر وهمي محلي (طلب التوكن، الإرسال بالتوكن، شكل الـbody، تحويل الأخطاء، كاش التوكن).

**اللي مش متجرّب:** المخرجات عمرها ما اتطبعت على طابعة حرارية حقيقية. مكنش فيه طابعة ٥٨ أو ٨٠ مم، فمفيش حاجة هنا متأكدة على ورق: شكل الحروف على رأس الطباعة، المحاذاة على سطر ٣٨٤/٥٧٦ نقطة، قطع الورق، فتح الدرج، وسلوك فيرموير طابعة معيّنة في وضع `text`. المكتبة متأكدة من مكتبات مرجعية واختبارات بايتات وطابعة وهمية، وده حاجة تانية غير طابعة في محل. جرّب `wasl demo` على الهاردوير الحقيقي قبل ما تعتمد عليها، واعتبر مسار `text` خاص بكل طابعة لحد ما تتأكد.

ومش موجود كمان: أوضاع QR الرقمية والأبجدية (وصل بتستخدم byte mode دايمًا، صح لكن أكبر شوية)، وتبديل مجموعات Code 128 جوه نص مختلط (سلسلة أرقام جوه حروف بتفضل في set B)، ومراجع إشعارات الدائن في ETA (نوع المستند مدعوم، بلوك المراجع مش مبني).

## التطوير

```bash
npm install
npm run build
npm test
```

ملفات البيانات المتولّدة متكومّتة، فالبناء مش محتاج إنترنت:

- `packages/escpos/src/arabic/unicode-data.ts` — من قاعدة بيانات يونيكود، وتتولد بـ`node scripts/gen-unicode-data.mjs data/ucd`.
- `packages/escpos/src/font/atlas.ts` — صور الحروف من DejaVu Sans Mono وNoto Naskh Arabic، وتتولد بـ`python3 scripts/gen-font-atlas.py`.
- `packages/escpos/src/qr-tables.ts` و`barcode-tables.ts` و`codepages.ts` — جداول معيارية.
- `packages/escpos/test/fixtures/*.json` — المخرجات المتوقعة من المكتبات المرجعية، وتتولد بـ`python3 scripts/gen-fixtures.py`.

## الرخصة

MIT. بيانات الخطوط المضمّنة: DejaVu Sans Mono (رخصة Bitstream Vera) وNoto Naskh Arabic (SIL Open Font License 1.1).
