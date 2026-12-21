"""Build the plain-language Russian sergPlayer user guide in DOCX format."""
from pathlib import Path
from PIL import Image as PilImage

from docx import Document
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Mm, Pt, RGBColor

ROOT = Path(__file__).resolve().parent.parent
SHOTS_NEW = ROOT / "docs" / "screenshots" / "guide-v4.6.43"
SHOTS_OLD = ROOT / "docs" / "screenshots" / "guide"
ICON_PATH = ROOT / "app" / "public" / "app-icon-film-xl.png"
OUT = ROOT / "docs" / "sergPlayer_rukovodstvo_v4.6.43_full.docx"

ACCENT_HEX = "24738E"
ACCENT_SOFT_HEX = "E6F2F6"
SURFACE_HEX = "F3F7F9"
BORDER_HEX = "CDD6DB"

ACCENT = RGBColor(0x24, 0x73, 0x8E)
TEXT = RGBColor(0x1B, 0x1D, 0x1E)
MUTED = RGBColor(0x68, 0x71, 0x78)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

CONTENT_W_MM = 174.0


def set_cell_shading(cell, fill_hex: str) -> None:
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=100, bottom=100, left=140, right=140) -> None:
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for side, val in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        node = OxmlElement(f"w:{side}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def set_table_borders(table, color=BORDER_HEX, sz="4") -> None:
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'<w:bottom w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'<w:left w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'<w:right w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'<w:insideH w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'<w:insideV w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        "</w:tblBorders>"
    )
    tblPr.append(borders)


def set_callout_borders(table) -> None:
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'<w:top w:val="none"/>'
        f'<w:bottom w:val="none"/>'
        f'<w:right w:val="none"/>'
        f'<w:left w:val="single" w:sz="18" w:space="0" w:color="{ACCENT_HEX}"/>'
        "</w:tblBorders>"
    )
    tblPr.append(borders)


def set_borderless(table) -> None:
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="none"/><w:bottom w:val="none"/>'
        '<w:left w:val="none"/><w:right w:val="none"/>'
        '<w:insideH w:val="none"/><w:insideV w:val="none"/>'
        "</w:tblBorders>"
    )
    tblPr.append(borders)


def set_repeat_header(row) -> None:
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:tblHeader"))


def prevent_row_split(row) -> None:
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:cantSplit"))


def add_page_number_field(run) -> None:
    fldChar1 = parse_xml(f'<w:fldChar {nsdecls("w")} w:fldCharType="begin"/>')
    instrText = parse_xml(f'<w:instrText {nsdecls("w")} xml:space="preserve"> PAGE </w:instrText>')
    fldChar2 = parse_xml(f'<w:fldChar {nsdecls("w")} w:fldCharType="separate"/>')
    fldChar3 = parse_xml(f'<w:fldChar {nsdecls("w")} w:fldCharType="end"/>')
    run._r.append(fldChar1)
    run._r.append(instrText)
    run._r.append(fldChar2)
    run._r.append(fldChar3)


def resolve_shot(name: str) -> Path:
    p_new = SHOTS_NEW / name
    if p_new.exists():
        return p_new
    p_old = SHOTS_OLD / name
    if p_old.exists():
        return p_old
    raise FileNotFoundError(f"Screenshot not found: {name}")


def init_document() -> Document:
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Mm(210)
    sec.page_height = Mm(297)
    sec.left_margin = Mm(18)
    sec.right_margin = Mm(18)
    sec.top_margin = Mm(18)
    sec.bottom_margin = Mm(18)
    sec.different_first_page_header_footer = True

    normal = doc.styles["Normal"]
    normal.font.name = "Segoe UI"
    normal.font.size = Pt(10)
    normal.font.color.rgb = TEXT
    normal.paragraph_format.space_after = Pt(5)
    normal.paragraph_format.line_spacing = 1.18

    hdr = sec.header.paragraphs[0]
    hdr.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r_h = hdr.add_run("sergPlayer · Руководство пользователя")
    r_h.font.name = "Segoe UI"
    r_h.font.size = Pt(8)
    r_h.font.color.rgb = MUTED

    ftr = sec.footer.paragraphs[0]
    ftr.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r_f1 = ftr.add_run("Стр. ")
    r_f1.font.name = "Segoe UI"
    r_f1.font.size = Pt(8.5)
    r_f1.font.color.rgb = MUTED
    r_pg = ftr.add_run()
    r_pg.font.name = "Segoe UI"
    r_pg.font.size = Pt(8.5)
    r_pg.font.color.rgb = MUTED
    add_page_number_field(r_pg)

    doc.core_properties.title = "sergPlayer — Руководство пользователя"
    doc.core_properties.author = "sergPlayer"
    doc.core_properties.subject = "Руководство пользователя для Smart TV"
    return doc


def add_kicker(doc: Document, text: str):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after = Pt(1)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text.upper())
    r.font.name = "Segoe UI"
    r.font.size = Pt(8)
    r.font.bold = True
    r.font.color.rgb = ACCENT
    return p


def add_h1(doc: Document, kicker: str, title: str):
    add_kicker(doc, kicker)
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(title)
    r.font.name = "Segoe UI"
    r.font.size = Pt(18)
    r.font.bold = True
    r.font.color.rgb = TEXT
    return p


def add_h2(doc: Document, title: str):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(title)
    r.font.name = "Segoe UI"
    r.font.size = Pt(12.5)
    r.font.bold = True
    r.font.color.rgb = ACCENT
    return p


def add_para(doc: Document, text: str, bold_prefix: str = "", space_after: float = 5):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(space_after)
    if bold_prefix:
        rb = p.add_run(bold_prefix)
        rb.font.bold = True
        rb.font.color.rgb = TEXT
    r = p.add_run(text)
    r.font.color.rgb = TEXT
    return p


def add_bullets(doc: Document, items):
    for item in items:
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Mm(6)
        p.paragraph_format.first_line_indent = Mm(-3.5)
        p.paragraph_format.space_after = Pt(3)
        rb = p.add_run("•  ")
        rb.font.bold = True
        rb.font.color.rgb = ACCENT
        if isinstance(item, tuple):
            lead, rest = item
            rl = p.add_run(lead)
            rl.font.bold = True
            rl.font.color.rgb = TEXT
            rr = p.add_run(rest)
            rr.font.color.rgb = TEXT
        else:
            rr = p.add_run(item)
            rr.font.color.rgb = TEXT


def add_note_box(doc: Document, title: str, items):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    tbl.columns[0].width = Mm(CONTENT_W_MM)
    cell = tbl.cell(0, 0)
    cell.width = Mm(CONTENT_W_MM)
    set_cell_shading(cell, ACCENT_SOFT_HEX)
    set_cell_margins(cell, top=110, bottom=110, left=180, right=140)
    set_callout_borders(tbl)
    prevent_row_split(tbl.rows[0])

    p0 = cell.paragraphs[0]
    p0.paragraph_format.space_after = Pt(3)
    rt = p0.add_run(title)
    rt.font.bold = True
    rt.font.size = Pt(10)
    rt.font.color.rgb = ACCENT

    for idx, item in enumerate(items):
        p = cell.add_paragraph()
        p.paragraph_format.left_indent = Mm(4.5)
        p.paragraph_format.first_line_indent = Mm(-3)
        p.paragraph_format.space_after = Pt(2 if idx < len(items) - 1 else 0)
        r1 = p.add_run("• ")
        r1.font.bold = True
        r1.font.size = Pt(9.2)
        r1.font.color.rgb = ACCENT
        if isinstance(item, tuple):
            r_l = p.add_run(item[0])
            r_l.font.bold = True
            r_l.font.size = Pt(9.2)
            r_l.font.color.rgb = TEXT
            r_r = p.add_run(item[1])
            r_r.font.size = Pt(9.2)
            r_r.font.color.rgb = TEXT
        else:
            r2 = p.add_run(item)
            r2.font.size = Pt(9.2)
            r2.font.color.rgb = TEXT

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(4)


def add_table(doc: Document, headers, rows, widths_mm):
    tbl = doc.add_table(rows=len(rows) + 1, cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    set_table_borders(tbl)

    hdr_row = tbl.rows[0]
    set_repeat_header(hdr_row)
    prevent_row_split(hdr_row)
    for col_idx, text in enumerate(headers):
        c = hdr_row.cells[col_idx]
        c.width = Mm(widths_mm[col_idx])
        c.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(c, ACCENT_HEX)
        set_cell_margins(c, top=90, bottom=90, left=120, right=120)
        p = c.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(text)
        r.font.bold = True
        r.font.size = Pt(9)
        r.font.color.rgb = WHITE

    for r_idx, row_data in enumerate(rows):
        row = tbl.rows[r_idx + 1]
        prevent_row_split(row)
        bg = SURFACE_HEX if r_idx % 2 == 1 else "FFFFFF"
        for col_idx, val in enumerate(row_data):
            c = row.cells[col_idx]
            c.width = Mm(widths_mm[col_idx])
            c.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            set_cell_shading(c, bg)
            set_cell_margins(c, top=80, bottom=80, left=120, right=120)
            p = c.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.15
            if isinstance(val, tuple):
                rl = p.add_run(val[0])
                rl.font.bold = True
                rl.font.size = Pt(8.8)
                rl.font.color.rgb = TEXT
                rr = p.add_run(val[1])
                rr.font.size = Pt(8.8)
                rr.font.color.rgb = TEXT
            else:
                r = p.add_run(val)
                r.font.size = Pt(8.8)
                if col_idx == 0:
                    r.font.bold = True
                r.font.color.rgb = TEXT

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(4)


def add_shot(doc: Document, filename: str, caption: str, width_mm: float = 164.0):
    img_path = resolve_shot(filename)
    with PilImage.open(img_path) as im:
        iw, ih = im.size
    eff_w = width_mm
    max_h_mm = 165.0
    if eff_w * ih / iw > max_h_mm:
        eff_w = max_h_mm * iw / ih

    p_img = doc.add_paragraph()
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.paragraph_format.space_before = Pt(3)
    p_img.paragraph_format.space_after = Pt(2)
    p_img.paragraph_format.keep_with_next = True
    run_img = p_img.add_run()
    run_img.add_picture(str(img_path), width=Mm(eff_w))

    p_cap = doc.add_paragraph()
    p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_cap.paragraph_format.space_after = Pt(6)
    rc = p_cap.add_run(caption)
    rc.font.italic = True
    rc.font.size = Pt(8.5)
    rc.font.color.rgb = MUTED


def add_shot_pair(doc: Document, left_file: str, left_cap: str, right_file: str, right_cap: str):
    tbl = doc.add_table(rows=2, cols=2)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    set_borderless(tbl)
    col_w = 85.0
    pic_w = 82.0
    for row in tbl.rows:
        prevent_row_split(row)
    for col_idx, (fname, cap) in enumerate(((left_file, left_cap), (right_file, right_cap))):
        p_cell = tbl.cell(0, col_idx)
        p_cell.width = Mm(col_w)
        set_cell_margins(p_cell, top=20, bottom=20, left=30, right=30)
        p = p_cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(0)
        p.add_run().add_picture(str(resolve_shot(fname)), width=Mm(pic_w))

        c_cell = tbl.cell(1, col_idx)
        c_cell.width = Mm(col_w)
        set_cell_margins(c_cell, top=10, bottom=40, left=30, right=30)
        cp = c_cell.paragraphs[0]
        cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cp.paragraph_format.space_after = Pt(0)
        rc = cp.add_run(cap)
        rc.font.italic = True
        rc.font.size = Pt(8.2)
        rc.font.color.rgb = MUTED

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(4)


def build_cover(doc: Document) -> None:
    hdr_tbl = doc.add_table(rows=1, cols=2)
    hdr_tbl.autofit = False
    set_borderless(hdr_tbl)
    c0 = hdr_tbl.cell(0, 0)
    c1 = hdr_tbl.cell(0, 1)
    c0.width = Mm(24)
    c1.width = Mm(150)
    c0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    c1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER

    p_ico = c0.paragraphs[0]
    p_ico.paragraph_format.space_after = Pt(0)
    if ICON_PATH.exists():
        p_ico.add_run().add_picture(str(ICON_PATH), width=Mm(19))

    p_brand = c1.paragraphs[0]
    p_brand.paragraph_format.space_after = Pt(1)
    r_b = p_brand.add_run("sergPlayer")
    r_b.font.size = Pt(16)
    r_b.font.bold = True
    r_b.font.color.rgb = TEXT
    p_tag = c1.add_paragraph()
    p_tag.paragraph_format.space_after = Pt(0)
    r_t = p_tag.add_run("SMART TV · ПОЛНАЯ ВЕРСИЯ 4.6.43")
    r_t.font.size = Pt(8.5)
    r_t.font.bold = True
    r_t.font.color.rgb = ACCENT

    p_sp = doc.add_paragraph()
    p_sp.paragraph_format.space_after = Pt(8)

    p_title = doc.add_paragraph()
    p_title.paragraph_format.space_after = Pt(4)
    rt = p_title.add_run("Руководство пользователя")
    rt.font.size = Pt(28)
    rt.font.bold = True
    rt.font.color.rgb = TEXT

    p_sub = doc.add_paragraph()
    p_sub.paragraph_format.space_after = Pt(10)
    rs = p_sub.add_run("Фильмы, сериалы, телевидение, поиск и торренты на экране телевизора")
    rs.font.size = Pt(13)
    rs.font.color.rgb = ACCENT

    add_para(
        doc,
        "sergPlayer объединяет в одном удобном интерфейсе для телевизора витрину свежих фильмов и сериалов, "
        "ваши списки телеканалов с программой передач, сквозной поиск, избранное и встроенное воспроизведение "
        "торрентов. Сразу после установки приложение готово к работе, а управлять им легко как обычным "
        "пультом, так и со смартфона.",
        space_after=8,
    )

    add_note_box(
        doc,
        "Основные возможности",
        [
            ("Готовая витрина новинок: ", "подборки фильмов, сериалов, мультфильмов, телешоу и юмора на стартовом экране."),
            ("Телевидение и программа передач: ", "добавление любых своих плейлистов с папками каналов и телегидом."),
            ("Просмотр без лишних устройств: ", "встроенное воспроизведение торрентов прямо на телевизоре."),
            ("Свой поиск торрентов: ", "возможность подключить личные поисковые серверы JacRed и Jackett."),
            ("Удобство с телефона: ", "отправка плейлистов, резервное копирование и ввод текста по QR-коду."),
        ],
    )

    add_shot(doc, "home.jpg", "Главный экран sergPlayer: подборки новинок с постерами и быстрый доступ к разделам", 164.0)

    p_foot = doc.add_paragraph()
    p_foot.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_foot.paragraph_format.space_before = Pt(2)
    rf = p_foot.add_run("LG Smart TV (webOS 22+) · управление обычным пультом, аэромышью и с телефона")
    rf.font.size = Pt(8.5)
    rf.font.color.rgb = MUTED

    doc.add_page_break()


def build_doc() -> None:
    doc = init_document()
    build_cover(doc)

    # 1. Возможности
    add_h1(doc, "1. Возможности приложения", "Всё для кино и ТВ в одном месте")
    add_para(
        doc,
        "sergPlayer разработан специально для большого экрана телевизора: крупные обложки, читаемые шрифты, "
        "продуманная навигация стрелками пульта и минимум лишних нажатий. В полной версии уже встроены все "
        "необходимые компоненты — вам не нужно искать и устанавливать дополнения вручную.",
    )
    add_bullets(doc, [
        ("Свежие фильмы и сериалы: ", "стартовый каталог регулярно обновляется и сортирует новинки по жанрам и рубрикам."),
        ("Несколько вариантов просмотра: ", "в карточке фильма можно выбрать качество видео, нужную озвучку или подходящую раздачу."),
        ("Актёры и фильмография: ", "рядом с описанием показаны актёры с фотографиями — нажатие по актёру сразу найдёт другие фильмы с его участием."),
        ("Телеканалы с телепрограммой: ", "добавляйте свои плейлисты и смотрите, какая передача идёт прямо сейчас и что будет дальше."),
        ("Забота о конфиденциальности: ", "приложение не собирает и не передаёт аппаратные идентификаторы вашего телевизора."),
    ])
    add_shot(doc, "catalog-grid.jpg", "Плиточный вид каталога: постеры, оценки, качество видео и настройка масштаба", 162.0)
    doc.add_page_break()

    # 2. Установка и первый запуск
    add_h1(doc, "2. Установка и старт", "Как установить приложение на телевизор")
    add_para(
        doc,
        "Полная версия поставляется единым файлом установки для телевизоров LG Smart TV. Поскольку пакет "
        "содержит встроенные расширения и поддержку торрентов, установка выполняется через режим разработчика LG.",
    )
    add_h2(doc, "Порядок установки")
    add_bullets(doc, [
        ("1. Учётная запись разработчика LG. ", "Создайте бесплатный аккаунт на сайте разработчиков LG (webostv.developer.lge.com) и подтвердите электронную почту."),
        ("2. Включение режима разработчика на ТВ. ", "Установите на телевизор приложение Developer Mode из стандартного магазина LG, войдите под тем же аккаунтом, включите режим разработчика (телевизор перезагрузится), затем снова откройте Developer Mode и включите сервер ключей."),
        ("3. Загрузка файла на ТВ. ", "Откройте на компьютере программу webOS Dev Manager, добавьте телевизор по его домашнему IP-адресу и введите код с экрана Developer Mode. Выберите файл установки sergPlayer — приложение появится на главном экране телевизора. При обновлении поверх старой версии все ваши плейлисты, избранное и настройки сохраняются."),
        ("4. Первый запуск. ", "При первом входе ознакомьтесь с пользовательским соглашением и нажмите кнопку принятия. Приложение автоматически подготовит встроенные модули и сразу откроет главный экран с новинками."),
    ])
    add_note_box(
        doc,
        "Как не потерять приложение после установки",
        [
            "Режим разработчика LG действует ограниченное время (до 1000 часов, примерно 41 день). Если таймер истечёт, телевизор скроет или удалит вручную установленные программы.",
            "Раз в месяц заходите в приложение Developer Mode на телевизоре и нажимайте кнопку продления (EXTEND) — счётчик обновится, а все данные останутся на месте.",
            "Передавать файл установки самого приложения через экран телефона нельзя: телефон нужен только для плейлистов, дополнительных модулей и резервных копий.",
        ],
    )
    doc.add_page_break()

    # 3. Главный экран и каталоги
    add_h1(doc, "3. Главный экран и каталоги", "Рубрики, плитка, список и настройка вида")
    add_para(
        doc,
        "На главном экране фильмы и передачи распределены по удобным горизонтальным рядам: новинки кино, "
        "российские и зарубежные сериалы, мультфильмы, аниме, телешоу, юмор и популярные подборки. "
        "В самом конце страницы расположены ваши личные ряды — «Избранное» и «Вы смотрели».",
    )
    add_h2(doc, "Настройка отображения под ваш экран")
    add_bullets(doc, [
        ("Порядок категорий: ", "кнопка «Категории» в верхней части главного экрана позволяет скрыть ненужные ряды, поменять их местами или добавить собственные подборки."),
        ("Плитка и список: ", "по умолчанию каталоги открываются в виде плитки с постерами. Переключатель в шапке экрана мгновенно меняет плитку на подробный список и обратно."),
        ("Размер постеров и шрифта: ", "кнопки A− и A+ позволяют отдельно настроить размер плиток (от 25% до 150%) и размер текста (от 75% до 175%). Выбранный масштаб запоминается."),
        ("Отметка избранного: ", "если вы добавили фильм или сериал в избранное, в любом каталоге под оценкой на его постере появится золотая звёздочка."),
    ])
    add_h2(doc, "Боковое меню разделов")
    add_para(
        doc,
        "Сдвиньте фокус влево (или нажмите кнопку меню на экране), чтобы открыть быстрый переход между "
        "разделами: «Главная», «Источники», «Поиск», «История», «Настройки» и «Модули».",
    )
    doc.add_page_break()

    # 4. Карточка фильма
    add_h1(doc, "4. Карточка фильма и серии", "Выбор варианта просмотра, фильтр и актёры")
    add_para(
        doc,
        "При выборе фильма или сериала открывается подробная карточка. В левой части собран список доступных "
        "вариантов просмотра (разное качество, озвучки и серии), а в правой — обложка, рейтинг, длительность, "
        "единое описание сюжета и актёрский состав.",
    )
    add_shot(doc, "catalog-detail.jpg", "Карточка фильма: список вариантов слева, описание, фильтр источников и актёры с фото", 164.0)
    add_bullets(doc, [
        ("Единое описание и детали варианта: ", "описание фильма всегда остаётся единым, а верхняя плашка над ним показывает качество, размер файла и данные выбранной слева строки."),
        ("Фильтр и сортировка списка: ", "кнопка «Найдено в источниках» помогает оставить варианты только из нужного источника, а кнопка [↑ ↓] меняет порядок сортировки списка."),
        ("Настройка шрифта и обновление: ", "над списком и над описанием на одном уровне расположены кнопки A−/A+ для чтения без напряжения глаз и кнопка обновления карточки."),
        ("Актёры с фотографиями: ", "под описанием отображаются карточки актёров. Выберите любого актёра и нажмите ОК — откроется поиск всех фильмов и передач с его участием."),
        ("Дополнительный поиск: ", "в нижней части экрана закреплены кнопки «Найти ещё» (ищет дополнительные варианты просмотра) и «Похожие раздачи» (для телешоу и юмора — подбирает выпуски за текущий и прошлые годы)."),
        ("Отметки прогресса: ", "на просмотренных файлах и сериях сразу видна полоска прогресса или значок завершения."),
    ])
    doc.add_page_break()

    # 5. Телевидение и плейлисты
    add_h1(doc, "5. Телевидение и свои плейлисты", "Каналы, папки групп и программа передач")
    add_para(
        doc,
        "В разделе «Источники» собраны ваши телеканалы и все доступные каталоги. Чтобы добавить свой список "
        "телеканалов или видео, нажмите «Добавить источник», укажите название и ссылку на плейлист (или "
        "воспользуйтесь загрузкой файла с телефона).",
    )
    add_shot(doc, "add-source.jpg", "Добавление нового плейлиста: название, адрес списка и программа передач", 136.0)
    add_shot_pair(
        doc,
        "catalog-folders.jpg", "Группы каналов отображаются в виде папок",
        "catalog-split.jpg", "Список каналов с программой передач «Сейчас и далее»",
    )
    add_bullets(doc, [
        ("Удобная сортировка по папкам: ", "если в плейлисте каналы разделены по тематикам (Кино, Новости, Спорт, Детские), на первом экране появятся соответствующие папки."),
        ("Телепрограмма наглядно: ", "при наличии программы передач рядом с названием канала показывается текущая передача и время до её окончания."),
        ("Стартовый плейлист: ", "на карточке источника можно открыть меню действий (кнопка Menu или долгое удержание ОК) и выбрать «Сделать по умолчанию». Также здесь доступны обновление и удаление (Зелёная и Красная кнопки пульта)."),
    ])
    doc.add_page_break()

    # 6. Поиск, избранное, история
    add_h1(doc, "6. Поиск, избранное и история", "Быстрый доступ к любимым фильмам")
    add_para(
        doc,
        "Раздел «Поиск» ищет совпадения сразу по всем подключённым каталогам и вашим плейлистам. "
        "Наберите название на экранной клавиатуре или отправьте запрос со смартфона — последние 10 запросов "
        "сохраняются под строкой поиска для быстрого повтора.",
    )
    add_shot(doc, "search.jpg", "Экран поиска: быстрый ввод названия на ТВ или с телефона и история запросов", 158.0)
    add_bullets(doc, [
        ("Поиск со смартфона: ", "нажмите «Поиск с телефона», отсканируйте QR-код и введите сложное название на обычной клавиатуре смартфона — поиск на ТВ запустится сам."),
        ("Избранное без лишних шагов: ", "удерживайте кнопку ОК на любой карточке в каталоге (или нажмите значок звезды прямо в плеере), чтобы добавить фильм или канал в избранное."),
        ("История и продолжение просмотра: ", "в разделе «История» хранятся недавно открытые фильмы, каналы и сериалы. Если вы остановили просмотр на середине, при следующем открытии плеер предложит продолжить с того же места или начать сначала."),
    ])
    doc.add_page_break()

    # 7. Управление с телефона
    add_h1(doc, "7. Управление с телефона", "Загрузка файлов, поиск и резервная копия")
    add_para(
        doc,
        "Нажмите кнопку «С телефона» в разделах «Источники», «Поиск» или «Модули». Телевизор покажет "
        "QR-код — наведите на него камеру смартфона (телефон и телевизор должны быть подключены к одному Wi-Fi). "
        "На открывшейся странице доступны три вкладки без установки лишних программ на смартфон.",
    )
    add_shot(doc, "phone-page.jpg", "Страница для смартфона: поиск на ТВ, добавление плейлистов, модулей и резервная копия", 76.0)
    add_table(
        doc,
        ["Вкладка на телефоне", "Что можно сделать"],
        [
            ("Плейлисты и поиск", "Ввести запрос для поиска на телевизоре, вставить ссылку на плейлист или выбрать готовый файл с телефона — тип файла определится автоматически."),
            ("Модули", "Отправить на телевизор дополнительные модули или файлы оформления (скины)."),
            ("Резервная копия", "Сохранить архив со всеми настройками, плейлистами, избранным и историей на смартфон или восстановить всё на другом телевизоре."),
        ],
        [52.0, 122.0],
    )
    add_note_box(
        doc,
        "Полезно знать",
        [
            "Страница с телефона работает только пока на экране телевизора открыто окно с QR-кодом.",
            "Если вы часто тестируете новые настройки или обновляете телевизор, заранее сохраните резервную копию на телефон — восстановление занимает несколько секунд.",
        ],
    )
    doc.add_page_break()

    # 8. Плеер, озвучка и субтитры
    add_h1(doc, "8. Плеер, звук и субтитры", "Управление просмотром, дорожки и торренты")
    add_para(
        doc,
        "Во время просмотра интерфейс скрывается, чтобы ничего не отвлекало от экрана. Нажмите любую стрелку "
        "или ОК на пульте, чтобы показать полосу времени и панель кнопок. Ненужные кнопки (например, выбор "
        "качества или субтитров, если в фильме только одна дорожка) автоматически скрываются.",
    )
    add_shot(doc, "player.jpg", "Плеер: панель управления, полоса перемотки и отображение субтитров поверх видео", 162.0)
    add_h2(doc, "Понятный выбор озвучки и субтитров")
    add_para(
        doc,
        "Меню выбора звука показывает понятные названия дорожек: язык, студию озвучки, формат и число каналов "
        "(например, 5.1 или стерео). Плеер также умеет показывать встроенные субтитры даже в тех форматах "
        "видеофайлов, где стандартный плеер телевизора их не видит.",
    )
    add_shot_pair(
        doc,
        "player-audio-dialog.jpg", "Меню аудиодорожек с языком, студией и параметрами звука",
        "player-subtitles-dialog.jpg", "Меню субтитров с разделением на форсированные и полные",
    )
    add_bullets(doc, [
        ("Форсированные и полные субтитры: ", "дорожки с пометкой «форсированные (только надписи)» переводят лишь титры, вывески и иностранную речь и молчат во время обычных диалогов. Чтобы видеть все диалоги, выбирайте дорожки ниже по списку (полные или SDH)."),
        ("Торренты без лишних серверов: ", "встроенный механизм воспроизводит торрент-раздачи прямо на телевизоре. Перед началом показа отображаются прогресс подготовки, скорость и число доступных источников (сидов)."),
        ("Инфо-панель (кнопка «i» или Info): ", "показывает параметры видео, режим воспроизведения и текущую нагрузку на телевизор."),
    ])
    add_h2(doc, "Настройка внешнего вида и синхронизации субтитров")
    add_para(
        doc,
        "Во время просмотра откройте меню субтитров (кнопка «Субтитры» на панели плеера или жёлтая кнопка пульта) "
        "и выберите пункт «Настройки субтитров». Все изменения применяются мгновенно и сохраняются автоматически. "
        "Если в момент настройки нет активной реплики, на экране отображается предпросмотр «Пример субтитров».",
    )
    add_table(
        doc,
        ["Параметр", "Диапазон и шаг", "По умолчанию", "Назначение"],
        [
            ("Размер шрифта (A- / A+)", "60% – 200% (шаг 10%)", "100%", "Делает текст субтитров крупнее или компактнее."),
            ("Междустрочный интервал (- / +)", "100% – 220% (шаг 10%)", "130%", "Регулирует расстояние между строками при многострочных репликах."),
            ("Положение (снизу) (- / +)", "2% – 40% (шаг 2%)", "6%", "Поднимает или опускает субтитры относительно нижнего края экрана."),
            ("Задержка (- / +)", "−30,0 с – +30,0 с (шаг 0,5 с)", "0 с", "Сдвигает субтитры по времени для синхронизации с речью (в том числе на паузе)."),
            ("Фон подложки (- / +)", "0% – 90% (шаг 10%)", "60%", "Настраивает прозрачность тёмной плашки под текстом."),
            ("Цвет текста", "Белый / Жёлтый / Голубой / Зелёный", "Белый", "Выбирает наиболее комфортный цвет для чтения."),
            ("Сбросить по умолчанию", "Кнопка", "—", "Возвращает все параметры субтитров к исходным значениям."),
        ],
        [44, 42, 24, 62],
    )
    doc.add_page_break()

    # 9. Подключение JacRed и Jackett
    add_h1(doc, "9. Поисковики JacRed и Jackett", "Подключение ваших личных серверов поиска")
    add_para(
        doc,
        "В приложении уже установлены расширения для поиска через личные серверы JacRed и Jackett, которые "
        "помогают кнопке «Найти ещё» находить ещё больше вариантов фильмов и сериалов. По умолчанию адреса "
        "и ключи доступа в них пустые — для работы нужно указать данные именно вашего сервера.",
    )
    add_shot(doc, "modules-jacred.jpg", "Раздел «Модули → Управление модулями»: поля настройки Jackett и JacRed", 162.0)
    add_h2(doc, "Как настроить поиск")
    add_bullets(doc, [
        ("1. Откройте раздел «Модули». ", "Перейдите в «Модули» через левое меню и откройте список «Управление модулями»."),
        ("2. Настройка Jackett. ", "Укажите адрес вашего сервера Jackett в домашней сети или интернете и вставьте ключ доступа (API-ключ), который отображается в личном кабинете Jackett. Поле «Индексеры» можно оставить со значением all для поиска по всем трекерам сразу или перечислить нужные через запятую."),
        ("3. Настройка JacRed. ", "Укажите адрес вашего сервера или нескольких зеркал через запятую. Если ваш сервер защищён ключом доступа, введите его в поле «API-ключ»."),
        ("4. Фильтр результатов. ", "При желании измените минимальное количество раздающих (сидов) и максимальное число строк в результатах поиска."),
    ])
    add_note_box(
        doc,
        "Рекомендации по подключению",
        [
            "Пока поля адреса пусты, поисковики не активны и не замедляют открытие карточек фильмов.",
            "Самый быстрый способ ввести длинный ключ доступа — открыть поиск или клавиатуру телевизора с телефона.",
            "Если сервер расположен у вас дома на компьютере или сетевом хранилище, убедитесь, что компьютер и телевизор находятся в одной домашней сети.",
        ],
    )
    doc.add_page_break()

    # 10. Настройки, оформление и защита
    add_h1(doc, "10. Настройки, темы и защита", "Персонализация интерфейса и родительский контроль")
    add_para(
        doc,
        "Все общие параметры приложения удобно разделены на пять вкладок в разделе «Настройки». Изменения "
        "применяются сразу и сохраняются автоматически.",
    )
    add_shot(doc, "settings.jpg", "Экран настроек: пять разделов для управления языком, плеером и внешним видом", 158.0)
    add_table(
        doc,
        ["Раздел настроек", "Что можно настроить"],
        [
            ("Общие", "Язык меню (русский / английский), часовой пояс для часов и телепрограммы, экран при запуске."),
            ("Воспроизведение", "Предпочтительный режим плеера, качество видео, размер буфера, автозапуск и автоматический переход к следующей серии."),
            ("Интерфейс", "Общий масштаб экрана, выбор экранной клавиатуры (системная или встроенная), время включения заставки, 10 тем оформления, цвет выделения, анимации и скрытие курсора."),
            ("Источники и данные", "Общая телепрограмма, частота обновления плейлистов, принудительное обновление всех списков и очистка кэша."),
            ("О приложении", "Версия программы, проверка обновлений, проверка состояния системы, обратная связь и сброс к начальным настройкам."),
        ],
        [44.0, 130.0],
    )
    add_shot_pair(
        doc,
        "skin-gallery.jpg", "Десять встроенных тем оформления на любой вкус",
        "screensaver.jpg", "Тёмная заставка с часами для защиты экрана от выгорания",
    )
    add_note_box(
        doc,
        "Дополнительные удобства",
        [
            "Если стандартная клавиатура телевизора кажется неудобной, в разделе «Интерфейс» можно переключиться на компактную встроенную клавиатуру.",
            "В разделе «Модули → Управление модулями → Родительский контроль» можно установить 4-значный PIN-код, чтобы защитить вход в приложение от детей.",
            "Чёрная заставка автоматически включается при бездействии (по умолчанию через 5 минут) и смещает часы раз в минуту для защиты OLED-экранов.",
        ],
    )
    doc.add_page_break()

    # 11. Пульт ДУ, поддержка и частые вопросы
    add_h1(doc, "11. Пульт и поддержка", "Горячие кнопки, обратная связь и помощь")
    add_table(
        doc,
        ["Кнопка на пульте", "Назначение"],
        [
            ("Стрелки (↑ ↓ ← →)", "Перемещение по карточкам и меню; во время просмотра ←/→ перематывают фильм (несколько нажатий суммируются), ↓ открывает нижние кнопки, ↑ возвращает к полосе времени."),
            ("ОК (Центр)", "Открыть фильм или канал, подтвердить выбор; долгое удержание ОК на карточке добавляет в «Избранное», а на плейлисте — открывает меню действий."),
            ("Назад (Back)", "Вернуться на предыдущий экран, закрыть всплывающее меню или выйти из плеера."),
            ("Menu / Info", "Меню действий для источника в каталоге; во время просмотра — окно информации о видео и состоянии телевизора."),
            ("Красная / Зелёная (в источниках)", "Красная — удалить выбранный плейлист; Зелёная — обновить список каналов или каталог."),
            ("Цветные кнопки (в плеере)", "Красная — Избранное; Зелёная — выбор озвучки; Жёлтая — субтитры; Синяя — выбор качества видео."),
            ("CH+ / CH−", "Переключение телеканалов или серий; в длинных списках — быстрое перелистывание по 10 строк."),
        ],
        [54.0, 120.0],
    )
    add_shot(doc, "feedback.jpg", "Настройки → О приложении → Обратная связь: быстрый переход в Telegram @sergplayer_bot", 132.0)

    add_h2(doc, "Ответы на частые вопросы")
    add_table(
        doc,
        ["Ситуация", "Как решить"],
        [
            ("Включены первые субтитры в списке, но диалоги не переводятся", "Первые 1–2 дорожки в фильмах часто бывают «форсированными (только надписи)» и срабатывают только на титрах и вывесках. Откройте меню субтитров и выберите полную дорожку ниже по списку."),
            ("Кнопка «Найти ещё» не показывает результаты из JacRed или Jackett", "Откройте «Модули → Управление модулями» и проверьте, что указан правильный адрес вашего сервера и ключ доступа, а сам сервер включён и доступен из домашней сети."),
            ("Торрент долго запускается или прерывается при перемотке", "Проверьте количество сидов (источников) в названии раздачи и стабильность подключения к интернету (для фильмов высокого качества лучше использовать кабель или Wi-Fi 5 ГГц)."),
            ("Не открывается добавленный с телефона плейлист", "Проверьте правильность ссылки на плейлист и подключение телевизора к интернету, затем нажмите «Обновить» на карточке источника."),
            ("Через несколько недель приложение пропало с экрана телевизора", "Истёк срок сессии режима разработчика LG. Откройте Developer Mode на ТВ, продлите или включите режим снова, установите приложение заново и при необходимости восстановите резервную копию с телефона."),
        ],
        [58.0, 116.0],
    )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    target = OUT
    try:
        doc.save(str(target))
    except PermissionError:
        target = ROOT / "docs" / "sergPlayer_rukovodstvo_v4.6.43_user.docx"
        doc.save(str(target))
    print(f"Saved DOCX: {target} ({target.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    build_doc()
