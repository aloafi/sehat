# جدول تصنيف مجموعات البيانات الحالية (DEC-02)

**الحالة:** كل المجموعات الآن `person` (الافتراضي). هذا الجدول **اقتراح فقط**؛ لم يتغير أي تصنيف، وأي تحويل إلى `operational` يحتاج اختيار أمين البيانات واعتماد معتمِد ثانٍ.

- مصدر الاقتراح: فحص آلي لأسماء المجموعات وأعمدتها في قاعدة الإنتاج (2026-12-07). لم يُفتح محتوى الصفوف.
- **R1:** الاسم والأعمدة تدل على مؤشرات أداء أو خطة أعمال، ولا يوجد عمود يعدّ أشخاصاً (مرضى، زيارات، تنويم، وفيات). يحتاج فتح الجدول للتأكيد قبل التحويل.
- **R2:** لا دليل كافٍ؛ يبقى الافتراضي (الحماية).
- **أعمدة شخصية:** فحص أسماء الأعمدة بقاعدة الخصوصية في الخادم (`private.pii_header`). النتيجة: **لا شيء في أي مجموعة**.
- **مكررة:** نفس الاسم وعدد الصفوف والأعمدة مرفوعة مرتين (رفع الملف نفسه مرتين). 34 زوجاً مكرراً (68 مجموعة)؛ يُقترح أرشفة نسخة من كل زوج بعد مراجعتك.
- «BP» = «Business Plan 2026 V3.1» (المجلد نفسه).

**العدد:** 119 مجموعة · مقترح `operational`: 115 · يبقى `person`: 4 · منشورة: 2

| المعرّف | الاسم | الصفوف | الحالة | التصنيف المقترح | السبب | أعمدة شخصية | مكررة |
|---|---|---|---|---|---|---|---|
| `7074a458` | BP_Backend_Data | 157 | بانتظار الاعتماد | operational | R1 | لا |  |
| `fb190637` | Business Plan 2026 V3.1 | 161 | بانتظار الاعتماد | operational | R1 | لا |  |
| `7a583dfd` | BP — CCCM — جدول 5 | 1 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `e92e7603` | BP — CCCM — جدول 5 | 1 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `3652fd07` | BP — Data_Entry — جدول 1 | 33 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `81aee976` | BP — Data_Entry — جدول 1 | 33 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `3fc19114` | BP — Data_Entry — جدول 2 | 30 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `9cf2fd59` | BP — Data_Entry — جدول 2 | 30 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `c451309b` | BP — Data_Entry — جدول 3 | 26 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `d3549704` | BP — Data_Entry — جدول 3 | 26 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `3a0b974e` | BP — Data_Entry — جدول 4 | 4 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `fe8fb80d` | BP — Data_Entry — جدول 4 | 4 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `044bb92e` | BP — Data_Entry — جدول 5 | 3 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `5a93fa82` | BP — Data_Entry — جدول 5 | 3 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `859246bb` | BP — Data_Entry — جدول 6 | 40 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `a82ed7e0` | BP — Data_Entry — جدول 6 | 40 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `5b5ee90f` | BP — Data_Entry — جدول 7 | 24 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `cb6f55cf` | BP — Data_Entry — جدول 7 | 24 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `71675ad3` | BP — DTT — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `14c5bc7c` | BP — DTT — جدول 3 | 4 | بانتظار الاعتماد | operational | R1 | لا |  |
| `1df114be` | BP — DTT — جدول 4 | 6 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `a2d91cff` | BP — DTT — جدول 4 | 6 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `15086509` | BP — Finance — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `8702f0be` | BP — Finance — جدول 4 | 3 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `d466b2b0` | BP — Finance — جدول 4 | 3 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `8325e82e` | BP — Finance — جدول 5 | 4 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `dd7e3cd5` | BP — Finance — جدول 5 | 4 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `07f47e26` | BP — GRC — جدول 5 | 3 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `d13f0773` | BP — GRC — جدول 5 | 3 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `9b2f6285` | BP — HCD — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `45e4394e` | BP — HCD — جدول 3 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `280dc86c` | BP — HCD — جدول 4 | 4 | بانتظار الاعتماد | operational | R1 | لا |  |
| `b4f32a48` | BP — HCD — جدول 5 | 16 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `fb063170` | BP — HCD — جدول 5 | 16 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `61b0e454` | BP — HCD — جدول 6 | 4 | بانتظار الاعتماد | operational | R1 | لا |  |
| `db89842e` | BP — HCD — جدول 7 | 9 | بانتظار الاعتماد | operational | R1 | لا |  |
| `88a8ad54` | BP — HCD-Moc — جدول 4 | 15 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `ee5ba89c` | BP — HCD-Moc — جدول 4 | 15 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `0a5d06c5` | BP — HCD-Moc — جدول 5 | 12 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `ca8f3464` | BP — HCD-Moc — جدول 5 | 12 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `db5b378c` | BP — HCD-Moc — جدول 6 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `59231ed0` | BP — HCD-Pf — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `e0e41009` | BP — HCD-Pf — جدول 3 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `9bc9cd36` | BP — HCD-Pf — جدول 5 | 36 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `dd831393` | BP — HCD-Pf — جدول 5 | 36 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `82244537` | BP — HCD-Pf — جدول 7 | 27 | بانتظار الاعتماد | operational | R1 | لا |  |
| `16917dd0` | BP — HR — جدول 5 | 14 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `20b0fecc` | BP — HR — جدول 5 | 14 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `666e211b` | BP — HR — جدول 6 | 12 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `ab2746e4` | BP — HR — جدول 6 | 12 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `c99ce0f5` | BP — HS — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `03c103cc` | BP — HS — جدول 4 | 19 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `8ffe10f3` | BP — HS — جدول 4 | 19 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `6dc2f85f` | BP — HS — جدول 5 | 13 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `9b832946` | BP — HS — جدول 5 | 13 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `68e3565e` | BP — HS — جدول 6 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `0dab47bb` | BP — Internal Audit — جدول 4 | 1 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `eca800df` | BP — Internal Audit — جدول 4 | 1 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `1cd9194e` | BP — Internal Audit — جدول 5 | 4 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `ed521cd0` | BP — Internal Audit — جدول 5 | 4 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `876d6b7b` | BP — KPI Name | 2 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `c3024ff2` | BP — KPI Name | 2 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `af32d7a5` | BP — KPI_Master | 175 | بانتظار الاعتماد | operational | R1 | لا |  |
| `41e07377` | BP — MasterSheet — جدول 1 | 139 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `cb015058` | BP — MasterSheet — جدول 1 | 139 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `9633e433` | BP — MasterSheet — جدول 2 | 73 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `a716c272` | BP — MasterSheet — جدول 2 | 73 | منشورة | operational | R1 | لا | نعم |
| `0b49ebc7` | BP — Not Achieved KPIs | 312 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `413da323` | BP — Not Achieved KPIs | 312 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `47b4bff3` | BP — Operation — جدول 4 | 7 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `83fb9852` | BP — Operation — جدول 4 | 7 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `00528877` | BP — Operation — جدول 5 | 12 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `cdee240b` | BP — Operation — جدول 5 | 12 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `7dda4e1a` | BP — PMO — جدول 4 | 2 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `9d90e6e2` | BP — PMO — جدول 4 | 2 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `76d4fc3f` | BP — PMO — جدول 5 | 11 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `7e03de31` | BP — PMO — جدول 5 | 11 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `5e84f11c` | BP — Quality — جدول 4 | 16 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `8e0889b8` | BP — Quality — جدول 4 | 16 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `3d1d1771` | BP — Quality — جدول 5 | 12 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `c37a8853` | BP — Quality — جدول 5 | 12 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `2e803c1b` | BP — Reference | 161 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `fd188921` | BP — Reference | 161 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `45f846a5` | BP — Sheet18 | 161 | بانتظار الاعتماد | operational | R1 | لا |  |
| `7d29be79` | Data_Entry — جدول 2 | 30 | بانتظار الاعتماد | operational | R1 | لا |  |
| `3bcd3ca7` | Data_Entry — جدول 3 | 26 | بانتظار الاعتماد | operational | R1 | لا |  |
| `19f69c99` | Data_Entry — جدول 4 | 4 | بانتظار الاعتماد | operational | R1 | لا |  |
| `a448fb16` | Data_Entry — جدول 5 | 3 | بانتظار الاعتماد | operational | R1 | لا |  |
| `de81b7b2` | Data_Entry — جدول 6 | 40 | بانتظار الاعتماد | operational | R1 | لا |  |
| `cf03007c` | Data_Entry — جدول 7 | 24 | بانتظار الاعتماد | operational | R1 | لا |  |
| `184aeeba` | DTT — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `0417d0e6` | Finance — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `6104458c` | GRC — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `d9106558` | GRC — جدول 3 | 1 | بانتظار الاعتماد | person | R2 | لا |  |
| `a2519e4d` | GRC — جدول 4 | 4 | بانتظار الاعتماد | operational | R1 | لا |  |
| `4a3264b0` | HCD — جدول 4 | 4 | بانتظار الاعتماد | operational | R1 | لا |  |
| `879b72e6` | HCD-Moc — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `33f7fa7e` | HR — جدول 4 | 4 | بانتظار الاعتماد | operational | R1 | لا |  |
| `b0a56f14` | HS — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `74ba1c31` | Internal Audit — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `03f0544f` | KPI_Master | 175 | بانتظار الاعتماد | operational | R1 | لا |  |
| `70be0eb3` | Not Achieved KPIs | 312 | بانتظار الاعتماد | operational | R1 | لا |  |
| `495f69b9` | Numerator | 2 | بانتظار الاعتماد | operational | R1 | لا |  |
| `67019ddb` | Operation — جدول 2 | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `553323da` | Reference | 161 | بانتظار الاعتماد | operational | R1 | لا |  |
| `2cc2bcfe` | مدمج: Data_Entry + HHC | 36 | بانتظار الاعتماد | operational | R1 | لا |  |
| `c82f201d` | مدمج: HCD + HCD-Moc + … + MasterSheet (12 ورقة) | 260 | بانتظار الاعتماد | operational | R1 | لا |  |
| `d0c69c27` | مدمج: HCD + HCD-Pf | 4 | بانتظار الاعتماد | operational | R1 | لا |  |
| `1c66c43f` | مدمج: HCD + HCD-Pf + … (14 ورقة) | 297 | بانتظار الاعتماد | operational | R1 | لا |  |
| `6f402013` | مدمج: HCD + HCD-Pf + … (10 أوراق) | 48 | بانتظار الاعتماد | person | R2 | لا |  |
| `306bf9d7` | مدمج: HCD + HR | 4 | بانتظار الاعتماد | person | R2 | لا |  |
| `67b92234` | مدمج: HCD-Moc + HS + … (6 أوراق) | 12 | بانتظار الاعتماد | operational | R1 | لا |  |
| `cacc449b` | مدمج: HCD-Pf + CCCM | 4 | بانتظار الاعتماد | person | R2 | لا |  |
| `eee26c1b` | مدمج: PMO + CCCM | 4 | بانتظار الاعتماد | operational | R1 | لا |  |
| `46cace31` | business plan | 9 | منشورة | operational | R1 | لا |  |
| `1df9c47b` | المؤشرات | 1 | بانتظار الاعتماد | operational | R1 | لا |  |
| `3d090351` | المؤشرات | 5 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `7963fb98` | المؤشرات | 5 | بانتظار الاعتماد | operational | R1 | لا | نعم |
| `1ea617d8` | مؤشرات رضى المستفيدين والبوابة - نوفمبر | 5 | بانتظار الاعتماد | operational | R1 | لا |  |
