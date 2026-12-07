#!/usr/bin/env python3
"""
V6 phase 1 — name inventory of the 119 datasets in production (read on 2026-12-07).

Datasets are grouped into logical tables (same sheet, same table index, same column signature); each group gets
a proposed folder, a proposed name or an action, and every proposed name is checked against the V6 §2.4 rules.
Nothing here changes data: the output is a proposal table for review (docs/v6/name-inventory.md).

Usage: python3 docs/v6/tools/inventory.py > docs/v6/name-inventory.md
"""
import re
import sys

BP = "خطة الأعمال"           # from «Business Plan 2026 V3.1» (year and version become metadata)
SAT = "مؤشرات رضا المستفيدين"  # from «المؤشرات» (the user named one copy «مؤشرات رضى المستفيدين والبوابة»)

# Department sheets. confident=False → the abbreviation's meaning must be confirmed before use.
DEPT = {
    "Finance": ("المالية", True), "HR": ("الموارد البشرية", True), "Operation": ("التشغيل", True),
    "Quality": ("الجودة", True), "GRC": ("الحوكمة والالتزام", True), "PMO": ("إدارة المشاريع", True),
    "Internal Audit": ("المراجعة الداخلية", True), "DTT": ("التحول الرقمي", False), "HCD": ("تقديم الرعاية", False),
    "HCD-Pf": ("أداء الرعاية", False), "HCD-Moc": ("نماذج الرعاية", False), "HS": ("الخدمات الصحية", False),
    "CCCM": (None, False),
}

# (sheet, table, signature, copies, rows, cols, short ids, published, first columns) — from the grouping query
G = [
    ("(مدمج)", None, "192d4d", 1, 12, 4, "67b92234", False, "المصدر | Numerator | عمود 3 | Double-Click Down ⬇️"),
    ("(مدمج)", None, "4e2586", 1, 4, 3, "306bf9d7", False, "المصدر | Month | Nov"),
    ("(مدمج)", None, "64e72b", 1, 297, 30, "1c66c43f", False, "المصدر | Domain | KPI Code | KPI NAME"),
    ("(مدمج)", None, "6d46b3", 1, 260, 3, "c82f201d", False, "المصدر | Month | Result"),
    ("(مدمج)", None, "8a3432", 1, 48, 3, "6f402013", False, "المصدر | عمود 2 | ACTIVE"),
    ("(مدمج)", None, "c7c487", 1, 36, 28, "2cc2bcfe", False, "المصدر | Domain | KPI Code | KPI NAME"),
    ("(مدمج)", None, "cad8e2", 1, 4, 3, "cacc449b", False, "المصدر | Month | Dec"),
    ("(مدمج)", None, "dfc879", 1, 4, 4, "eee26c1b", False, "المصدر | KPI Search | 6.11.3 | % ACO Gateway…"),
    ("(مدمج)", None, "ff5d73", 1, 4, 4, "d0c69c27", False, "المصدر | KPI Search | 1.2.9 | Days to Third…"),
    ("BP_Backend_Data", None, "cda654", 1, 157, 8, "7074a458", False, "Department | KPI Code | KPI Name | Frequency"),
    ("CCCM", "5", "ecc014", 2, 1, 29, "7a583dfd,e92e7603", False, "Domain | KPI Code | KPI NAME | Status"),
    ("Data_Entry", "1", "d91b13", 2, 33, 27, "81aee976,3652fd07", False, "Domain | KPI Code | KPI NAME | Status"),
    ("Data_Entry", "2", "422f9c", 3, 30, 22, "9cf2fd59,3fc19114,7d29be79", False, "8-MoC & Health Services… | 2.3.1 | Overall coverage… | Active"),
    ("Data_Entry", "3", "37476a", 3, 26, 3, "d3549704,c451309b,3bcd3ca7", False, "عمود 1 | عمود 2 | عمود 3"),
    ("Data_Entry", "4", "98cf3c", 3, 4, 22, "3a0b974e,fe8fb80d,19f69c99", False, "عمود 1 | 4.7.1 | % Of health facilities… | Active"),
    ("Data_Entry", "5", "aa8bb3", 3, 3, 3, "5a93fa82,044bb92e,a448fb16", False, "1 | 1 (2) | 1 (3)"),
    ("Data_Entry", "6", "83ec61", 3, 40, 22, "a82ed7e0,859246bb,de81b7b2", False, "عمود 1 | 5.9.13 | % of Facilities accreditted… | Active"),
    ("Data_Entry", "7", "3726f0", 3, 24, 3, "5b5ee90f,cb6f55cf,cf03007c", False, "1 | 1 (2) | 0.12345679012345678"),
    ("DTT", "2", "e21dc1", 2, 1, 3, "71675ad3,184aeeba", False, "KPI Search | 5.8.4 | Morgue Capacity"),
    ("DTT", "3", "0a0ee0", 1, 4, 4, "14c5bc7c", False, "KPI Description | Measures the percentage… | عمود 3 | عمود 4"),
    ("DTT", "4", "ecc014", 2, 6, 29, "1df114be,a2d91cff", False, "Domain | KPI Code | KPI NAME | Status"),
    ("Finance", "2", "02800e", 2, 1, 3, "15086509,0417d0e6", False, "KPI Search | 5.9.5 | Actual vs Budgeted Expenditure"),
    ("Finance", "4", "ecc014", 2, 3, 29, "d466b2b0,8702f0be", False, "Domain | KPI Code | KPI NAME | Status"),
    ("Finance", "5", "46bd44", 2, 4, 2, "dd7e3cd5,8325e82e", False, "Month | Result"),
    ("GRC", "2", "731e1b", 1, 1, 3, "6104458c", False, "KPI Search | 4.7.4 | % compliance NCA index"),
    ("GRC", "3", "fe40d0", 1, 1, 2, "d9106558", False, "Month | Feb"),
    ("GRC", "4", "c9846c", 1, 4, 4, "a2519e4d", False, "KPI Description | NCA standards compliance | عمود 3 | عمود 4"),
    ("GRC", "5", "ecc014", 2, 3, 29, "07f47e26,d13f0773", False, "Domain | KPI Code | KPI NAME | Status"),
    ("HCD", "2", "0d537b", 1, 1, 3, "9b2f6285", False, "KPI Search | 1.2.9 | Days to Third Next Available…"),
    ("HCD", "3", "c5d9e3", 1, 1, 2, "45e4394e", False, "Month | Nov"),
    ("HCD", "4", "a3024e", 2, 4, 4, "280dc86c,4a3264b0", False, "KPI Description | Death rate with OR procedures | عمود 3 | عمود 4"),
    ("HCD", "5", "ecc014", 2, 16, 29, "fb063170,b4f32a48", False, "Domain | KPI Code | KPI NAME | Status"),
    ("HCD", "6", "46bd44", 1, 4, 2, "61b0e454", False, "Month | Result"),
    ("HCD", "7", "d7a7df", 1, 9, 2, "db89842e", False, "عمود 1 | ACTIVE"),
    ("HCD-Moc", "2", "9ade0f", 1, 1, 3, "879b72e6", False, "KPI Search | 2.3.5 | Obesity Screening"),
    ("HCD-Moc", "4", "ecc014", 2, 15, 29, "ee5ba89c,88a8ad54", False, "Domain | KPI Code | KPI NAME | Status"),
    ("HCD-Moc", "5", "46bd44", 2, 12, 2, "ca8f3464,0a5d06c5", False, "Month | Result"),
    ("HCD-Moc", "6", "d7a7df", 1, 1, 2, "db5b378c", False, "عمود 1 | ACTIVE"),
    ("HCD-Pf", None, "681ede", 1, 2, 4, "495f69b9", False, "Numerator | Total percentages… | 4.98 | Double-Click Down ⬇️"),
    ("HCD-Pf", "2", "0d537b", 1, 1, 3, "59231ed0", False, "KPI Search | 1.2.9 | Days to Third Next Available…"),
    ("HCD-Pf", "3", "154220", 1, 1, 2, "e0e41009", False, "Month | Dec"),
    ("HCD-Pf", "5", "ecc014", 2, 36, 29, "dd831393,9bc9cd36", False, "Domain | KPI Code | KPI NAME | Status"),
    ("HCD-Pf", "7", "d7a7df", 1, 27, 2, "82244537", False, "عمود 1 | ACTIVE"),
    ("HR", "4", "6dbc30", 1, 4, 3, "33f7fa7e", False, "KPI Description | Nurse staffing ratio | عمود 3"),
    ("HR", "5", "ecc014", 2, 14, 29, "16917dd0,20b0fecc", False, "Domain | KPI Code | KPI NAME | Status"),
    ("HR", "6", "46bd44", 2, 12, 2, "ab2746e4,666e211b", False, "Month | Result"),
    ("HS", "2", "929b5a", 2, 1, 3, "c99ce0f5,b0a56f14", False, "KPI Search | 5.8.12 | Lab Turnaround Time (TAT)"),
    ("HS", "4", "ecc014", 2, 19, 29, "8ffe10f3,03c103cc", False, "Domain | KPI Code | KPI NAME | Status"),
    ("HS", "5", "46bd44", 2, 13, 2, "6dc2f85f,9b832946", False, "Month | Result"),
    ("HS", "6", "d7a7df", 1, 1, 2, "68e3565e", False, "عمود 1 | ACTIVE"),
    ("Internal Audit", "2", "638edf", 1, 1, 3, "74ba1c31", False, "KPI Search | 6.11.2 | % Compliance with Audit…"),
    ("Internal Audit", "4", "ecc014", 2, 1, 29, "eca800df,0dab47bb", False, "Domain | KPI Code | KPI NAME | Status"),
    ("Internal Audit", "5", "46bd44", 2, 4, 2, "1cd9194e,ed521cd0", False, "Month | Result"),
    ("KPI Name", None, "bdfada", 2, 2, 3, "876d6b7b,c3024ff2", False, "Numerator | عمود 2 | Double-Click Down ⬇️"),
    ("KPI_Master", None, "d52729", 2, 175, 12, "af32d7a5,03f0544f", False, "KPI Code | KPI Name | Numerator | Denominator"),
    ("MasterSheet", "1", "ecc014", 2, 139, 29, "41e07377,cb015058", False, "Domain | KPI Code | KPI NAME | Status"),
    ("MasterSheet", "2", "46bd44", 2, 73, 2, "a716c272,9633e433", True, "Month | Result"),
    ("Not Achieved KPIs", None, "4e7213", 3, 312, 16, "0b49ebc7,413da323,70be0eb3", False, "Department | KPI Code | KPI Name | Framework"),
    ("Operation", "2", "e5ae40", 1, 1, 3, "67019ddb", False, "KPI Search | 5.10.1 | % Hospital's Critical Supplies…"),
    ("Operation", "4", "ecc014", 2, 7, 29, "83fb9852,47b4bff3", False, "Domain | KPI Code | KPI NAME | Status"),
    ("Operation", "5", "46bd44", 2, 12, 2, "00528877,cdee240b", False, "Month | Result"),
    ("PMO", "4", "ecc014", 2, 2, 29, "9d90e6e2,7dda4e1a", False, "Domain | KPI Code | KPI NAME | Status"),
    ("PMO", "5", "46bd44", 2, 11, 2, "7e03de31,76d4fc3f", False, "Month | Result"),
    ("Quality", "4", "ecc014", 2, 16, 29, "5e84f11c,8e0889b8", False, "Domain | KPI Code | KPI NAME | Status"),
    ("Quality", "5", "46bd44", 2, 12, 2, "3d1d1771,c37a8853", False, "Month | Result"),
    ("Reference", None, "5e34f2", 3, 161, 16, "2e803c1b,fd188921,553323da", False, "Domain | KPI Code | KPI NAME | Status"),
    ("Sheet18", None, "d222a3", 2, 161, 11, "45f846a5,fb190637", False, "KPI Code | KPI Name | Numerator | Denominator"),
    ("ورقة1", None, "3ec637", 3, 5, 2, "3d090351,1ea617d8,7963fb98", False, "المؤشر | نوفمبر"),
    ("ورقة1", None, "4f4173", 1, 1, 1, "1df9c47b", False, "نوفمبر"),
    ("sehat-template.csv", None, "1e9d56", 1, 9, 6, "46cace31", True, "kpi_code | org_code | period | numerator"),
]

# Fragment kinds: parts of the workbook's own interface or forms, not data tables.
FRAG = {
    "0d537b": "خانة بحث عن مؤشر في واجهة الملف (صف واحد)", "e21dc1": "خانة بحث عن مؤشر", "02800e": "خانة بحث عن مؤشر",
    "731e1b": "خانة بحث عن مؤشر", "9ade0f": "خانة بحث عن مؤشر", "929b5a": "خانة بحث عن مؤشر", "638edf": "خانة بحث عن مؤشر",
    "e5ae40": "خانة بحث عن مؤشر", "fe40d0": "خانة اختيار الشهر (خلية واحدة)", "c5d9e3": "خانة اختيار الشهر",
    "154220": "خانة اختيار الشهر", "0a0ee0": "بطاقة وصف المؤشر المختار", "c9846c": "بطاقة وصف المؤشر المختار",
    "a3024e": "بطاقة وصف المؤشر المختار", "6dbc30": "بطاقة وصف المؤشر المختار",
    "d7a7df": "قائمة رموز مؤشرات قُرئت قيمتها «ACTIVE» كعنوان", "681ede": "خلايا حساب (بسط ونسبة) بلا جدول",
    "bdfada": "خلايا حساب (بسط) بلا جدول", "422f9c": "نموذج إدخال قُرئ صف بيانات فيه كعناوين",
    "37476a": "أرقام بلا عناوين (عمود 1، عمود 2…)", "98cf3c": "نموذج إدخال قُرئ صف بيانات فيه كعناوين",
    "aa8bb3": "أرقام بلا عناوين", "83ec61": "نموذج إدخال قُرئ صف بيانات فيه كعناوين", "3726f0": "أرقام بلا عناوين",
    "4f4173": "رقم واحد بلا عنوان", "192d4d": "دمج خلايا حساب", "4e2586": "دمج خانات اختيار الشهر",
    "cad8e2": "دمج خانات اختيار الشهر", "dfc879": "دمج خانات بحث", "ff5d73": "دمج خانات بحث",
    "8a3432": "دمج قوائم رموز بلا عناوين", "6d46b3": "دمج نتائج «المؤشر المختار» من أوراق مختلفة",
}


def propose(g):
    sh, tbl, sig, copies, rows, ncols, ids, pub, cols = g
    if sig in FRAG:
        return BP if sh != "ورقة1" else SAT, None, f"لا يُنشأ كملف: {FRAG[sig]}", "عالية"
    if sh == "sehat-template.csv":
        return "ملفات سابقة", None, "قالب مؤشرات بقيم فارغة (منشور الآن). يُؤرشف بعد موافقتك", "عالية"
    if sh == "ورقة1":
        return SAT, "نتائج الرضا حسب المؤشر", None, "عالية"
    fixed = {
        "BP_Backend_Data": ("نتائج المؤشرات حسب الإدارة", "عالية"),
        "KPI_Master": ("تعريفات المؤشرات", "عالية"),
        "Reference": ("مرجع المؤشرات والمستهدفات", "عالية"),
        "Not Achieved KPIs": ("المؤشرات غير المحققة حسب الإدارة", "عالية"),
        "Sheet18": ("تعريفات المؤشرات المختصرة", "متوسطة: تبدو نسخة أقصر من «تعريفات المؤشرات»"),
    }
    if sh in fixed:
        n, c = fixed[sh]
        return BP, n, None, c
    if sh == "MasterSheet" and tbl == "1":
        return BP, "مؤشرات الخطة حسب الشهر", None, "عالية"
    if sh == "MasterSheet" and tbl == "2":
        return BP, "نتائج المؤشر المختار حسب الشهر", None, "منخفضة: تتبع المؤشر المختار في الملف لحظة الرفع"
    if sh == "Data_Entry" and tbl == "1":
        return BP, "مؤشرات نموذج الإدخال حسب الشهر", None, "متوسطة"
    if sh == "(مدمج)" and sig == "64e72b":
        return BP, "مؤشرات الإدارات حسب الشهر", None, "متوسطة: دمج يدوي سابق لأوراق الإدارات"
    if sh == "(مدمج)" and sig == "c7c487":
        return BP, "مؤشرات الرعاية المنزلية حسب الشهر", None, "منخفضة: HHC تُقرأ «الرعاية المنزلية» ويحتاج تأكيداً"
    if sh in DEPT:
        ar, sure = DEPT[sh]
        if ar is None:
            return BP, None, f"يحتاج معنى الاختصار «{sh}» قبل التسمية", "—"
        conf = "عالية" if sure else f"متوسطة: معنى «{sh}» مُستنتج ويحتاج تأكيداً"
        if sig == "ecc014":
            return BP, f"مؤشرات {ar} حسب الشهر", None, conf
        if sig == "46bd44":
            return BP, f"نتائج {ar} للمؤشر المختار", None, "منخفضة: تتبع المؤشر المختار في الملف لحظة الرفع"
    return BP, None, "غير مصنّف", "—"


# ---------- V6 §2.4 rules (the server will enforce the same list) ----------
GENERIC = {"بيانات", "جدول", "ورقة", "ملف", "شيت", "نسخة", "نهائي", "مدمج"}
MONTHS = {"يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"}
ARABIC_ONLY = re.compile(r"^[ء-ي٠-٩ ]+$")


def check(name):
    errs = []
    words = name.split()
    if not ARABIC_ONLY.match(name): errs.append("أحرف غير عربية أو رموز")
    if not 2 <= len(words) <= 5: errs.append(f"{len(words)} كلمات")
    if len(name) > 40: errs.append(f"{len(name)} حرفاً")
    if any(w in GENERIC for w in words): errs.append("كلمة عامة")
    if any(w in MONTHS for w in words) or re.search(r"\d", name): errs.append("تاريخ أو رقم")
    return errs


def category(g, name, action):
    sh, tbl, sig = g[0], g[1], g[2]
    if sh == "sehat-template.csv" or (sh in DEPT and DEPT[sh][0] is None): return "decision"
    if not name: return "fragment"
    if sig == "46bd44" or sh == "(مدمج)" or (sh in DEPT and sig == "ecc014"): return "derived"
    return "core"


rows = [(g, *propose(g)) for g in G]
cat = {r[0][6]: category(r[0], r[2], r[3]) for r in rows}
dept_rows = sum(g[4] for g in G if g[0] in DEPT and g[2] == "ecc014")
master_rows = next(g[4] for g in G if g[0] == "MasterSheet" and g[1] == "1")
names_by_folder = {}
for g, folder, name, action, conf in rows:
    if name: names_by_folder.setdefault(folder, []).append(name)
dupes = {(f, n) for f, ns in names_by_folder.items() for n in ns if ns.count(n) > 1}

total = sum(g[3] for g in G)
kept = [r for r in rows if r[2]]
core = [r for r in rows if cat[r[0][6]] == "core"]
derived = [r for r in rows if cat[r[0][6]] == "derived"]
frag = [r for r in rows if cat[r[0][6]] == "fragment"]
decision = [r for r in rows if cat[r[0][6]] == "decision"]
extra_copies = sum(g[3] - 1 for g in G)
failed = [(r[2], check(r[2])) for r in kept if check(r[2])]

w = sys.stdout.write
w("# جرد أسماء ملفات البيانات الحالية (V6 — المرحلة 1)\n\n")
w("> **مقترح فقط. لم يتغير أي اسم ولا أي بيانات.** يُطبّق بعد موافقتك في المرحلة 3.1 (الترحيل).\n")
w("> المصدر: قاعدة الإنتاج، قراءة فقط، 2026-12-07. يُولَّد هذا الملف بـ `docs/v6/tools/inventory.py`.\n\n")
w("## الخلاصة\n\n")
w(f"| البند | العدد |\n|---|---|\n| مجموعات البيانات الحالية | {total} |\n| جداول منطقية مختلفة | {len(G)} |\n")
w(f"| نسخ مكررة من الجدول نفسه (رُفعت أكثر من مرة) | {extra_copies} |\n")
w(f"| **جداول بيانات أصلية** (مقترح بقاؤها) | **{len(core)}** |\n")
w(f"| جداول مشتقة من جدول آخر في الملف نفسه (تصفية أو دمج أو «المؤشر المختار») | {len(derived)} |\n")
w(f"| أجزاء من واجهة ملف Excel أو نماذج إدخال (ليست جداول بيانات) | {len(frag)} جدولاً ({sum(r[0][3] for r in frag)} مجموعة بيانات) |\n")
w(f"| تحتاج قرارك | {len(decision)} |\n")
w(f"| أسماء مقترحة تخالف قواعد V6 §2.4 | {len(failed)} من {len(kept)} |\n")
w(f"| أسماء مكررة داخل المجلد نفسه | {len(dupes)} |\n\n")
w(f"**أهم ملاحظة:** أوراق الإدارات الثلاث عشرة (HCD وHR وFinance…) مجموع صفوفها **{dept_rows}**، وهو عدد صفوف «MasterSheet» نفسه (**{master_rows}**). ")
w("أي أنها ليست بيانات جديدة: كل ورقة إدارة **لوحة داخل ملف Excel** تعرض جزءاً من الجدول الرئيسي، وفيها خانة بحث وخانة شهر وبطاقة وصف ورسم «للمؤشر المختار». ")
w("لهذا يقترح الجرد ملفات أصلية قليلة، وتصبح الإدارات **تصفية داخل المنصة** («حسب الإدارة») لا ملفات منفصلة. ")
w("محرك التسمية في V6 يجب أن يكتشف هذا النمط ويقترح استبعاد الورقة المشتقة مع سببها.\n\n")
w("**المجلدات المقترحة:**\n\n")
w(f"- «Business Plan 2026 V3.1» ← **«{BP}»**. «2026» تصبح فترة، و«V3.1» تُحذف.\n")
w(f"- «المؤشرات» (مع رموز اتجاه خفية لُصقت من تطبيق محادثة: U+200E وU+2068 وU+2069) ← **«{SAT}»**.\n")
w("- «sehat-template» ← **«ملفات سابقة»**.\n\n")

def table(title, items, note=""):
    w(f"## {title}\n\n{note}| المجلد | الاسم المقترح | الورقة الأصلية | الجدول | الصفوف × الأعمدة | النسخ الحالية | الثقة |\n|---|---|---|---|---|---|---|\n")
    for g, folder, name, action, conf in sorted(items, key=lambda r: (r[1], r[2] or "")):
        w(f"| {folder} | **{name or '—'}** | {g[0]} | {g[1] or '—'} | {g[4]} × {g[5]} | {g[3]} (`{g[6]}`){' · **منشور**' if g[7] else ''} | {action or conf} |\n")
    w("\n")

table("1. جداول البيانات الأصلية (مقترح بقاؤها)", core)
table("2. جداول مشتقة: مقترح ألا تُنشأ كملفات، وأسماؤها جاهزة إن أردتِ إبقاءها", derived,
      "تصفية للجدول الرئيسي حسب الإدارة، أو دمج يدوي سابق، أو بيانات رسم «المؤشر المختار» التي تتغير بحسب ما كان مختاراً في الملف لحظة الرفع.\n\n")
table("3. تحتاج قرارك", decision)
w("## 4. ما لا يُنشأ كملف (يُؤرشف في الترحيل بعد موافقتك)\n\n| الورقة الأصلية | الجدول | السبب | الصفوف × الأعمدة | النسخ (`المعرّفات`) |\n|---|---|---|---|---|\n")
for g, folder, name, action, conf in sorted(frag, key=lambda r: (r[0][0], r[0][1] or "")):
    w(f"| {g[0]} | {g[1] or '—'} | {action} | {g[4]} × {g[5]} | {g[3]} (`{g[6]}`) |\n")
w("\n## فحص القواعد\n\n")
if failed:
    for n, e in failed: w(f"- ✗ «{n}»: {'، '.join(e)}\n")
else:
    w(f"كل الأسماء المقترحة ({len(kept)}) تمر قواعد V6 §2.4: عربية، و2–5 كلمات، و≤ 40 حرفاً، بلا تواريخ ولا إصدارات ولا كلمات عامة، وفريدة داخل المجلد.\n")
print(f"core={len(core)} derived={len(derived)} decision={len(decision)} groups={len(G)} total={total} kept={len(kept)} frag={len(frag)} extra={extra_copies} failed={len(failed)} dupes={len(dupes)}", file=sys.stderr)
