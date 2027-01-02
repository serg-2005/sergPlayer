"""Build the plain-language Russian sergPlayer v4.9.0 user guide in DOCX and PDF formats."""
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

from PIL import Image as PilImage
from docx import Document
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Mm, Pt, RGBColor

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm as rl_mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Image as RLImage,
    KeepTogether,
    PageBreak as RLPageBreak,
    Paragraph as RLParagraph,
    SimpleDocTemplate,
    Spacer,
    Table as RLTable,
    TableStyle as RLTableStyle,
)

ROOT = Path(__file__).resolve().parent.parent
SHOTS_NEW = ROOT / "docs" / "screenshots" / "guide-v4.7.0"
SHOTS_PREV = ROOT / "docs" / "screenshots" / "guide-v4.6.43"
SHOTS_OLD = ROOT / "docs" / "screenshots" / "guide"
ICON_PATH = ROOT / "app" / "public" / "app-icon-film-xl.png"
OUT_DOCX = ROOT / "docs" / "sergPlayer_rukovodstvo_v4.9.0_full.docx"
OUT_PDF = ROOT / "docs" / "sergPlayer_rukovodstvo_v4.9.0_user.pdf"

ACCENT_HEX = "24738E"
ACCENT_SOFT_HEX = "E6F2F6"
SURFACE_HEX = "F3F7F9"
BORDER_HEX = "CDD6DB"

ACCENT = RGBColor(0x24, 0x73, 0x8E)
TEXT = RGBColor(0x1B, 0x1D, 0x1E)
MUTED = RGBColor(0x68, 0x71, 0x78)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

RL_ACCENT = colors.HexColor(f"#{ACCENT_HEX}")
RL_ACCENT_SOFT = colors.HexColor(f"#{ACCENT_SOFT_HEX}")
RL_SURFACE = colors.HexColor(f"#{SURFACE_HEX}")
RL_BORDER = colors.HexColor(f"#{BORDER_HEX}")
RL_TEXT = colors.HexColor("#1B1D1E")
RL_MUTED = colors.HexColor("#687178")

CONTENT_W_MM = 174.0

FONTS_DIR = Path("C:/Windows/Fonts")
pdfmetrics.registerFont(TTFont("GuideSans", str(FONTS_DIR / "segoeui.ttf")))
pdfmetrics.registerFont(TTFont("GuideSans-Bold", str(FONTS_DIR / "segoeuib.ttf")))
pdfmetrics.registerFont(TTFont("GuideSans-Italic", str(FONTS_DIR / "segoeuii.ttf")))
pdfmetrics.registerFontFamily(
    "GuideSans",
    normal="GuideSans",
    bold="GuideSans-Bold",
    italic="GuideSans-Italic",
)


def resolve_shot(name: str) -> Path:
    for folder in (SHOTS_NEW, SHOTS_PREV, SHOTS_OLD):
        candidate = folder / name
        if candidate.exists():
            return candidate
    raise FileNotFoundError(f"Screenshot not found: {name}")


# ── DOCX helpers ──────────────────────────────────────────────────────────────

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
        '<w:top w:val="none"/>'
        '<w:bottom w:val="none"/>'
        '<w:right w:val="none"/>'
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
    row._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))


def prevent_row_split(row) -> None:
    row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))


def add_page_number_field(run) -> None:
    run._r.append(parse_xml(f'<w:fldChar {nsdecls("w")} w:fldCharType="begin"/>'))
    run._r.append(parse_xml(f'<w:instrText {nsdecls("w")} xml:space="preserve"> PAGE </w:instrText>'))
    run._r.append(parse_xml(f'<w:fldChar {nsdecls("w")} w:fldCharType="separate"/>'))
    run._r.append(parse_xml(f'<w:fldChar {nsdecls("w")} w:fldCharType="end"/>'))


# ── Dual DOCX + PDF builder ───────────────────────────────────────────────────

class GuideBuilder:
    def __init__(self) -> None:
        # DOCX setup
        self.doc = Document()
        sec = self.doc.sections[0]
        sec.page_width = Mm(210)
        sec.page_height = Mm(297)
        sec.left_margin = Mm(18)
        sec.right_margin = Mm(18)
        sec.top_margin = Mm(18)
        sec.bottom_margin = Mm(18)
        sec.different_first_page_header_footer = True

        normal = self.doc.styles["Normal"]
        normal.font.name = "Segoe UI"
        normal.font.size = Pt(9.8)
        normal.font.color.rgb = TEXT
        normal.paragraph_format.space_after = Pt(4.5)
        normal.paragraph_format.line_spacing = 1.18

        hdr = sec.header.paragraphs[0]
        hdr.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        r_h = hdr.add_run("sergPlayer v4.7.0 · Руководство пользователя")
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

        self.doc.core_properties.title = "sergPlayer v4.7.0 — Руководство пользователя"
        self.doc.core_properties.author = "sergPlayer"
        self.doc.core_properties.subject = "Руководство пользователя для LG Smart TV (webOS)"

        # ReportLab setup
        self.story = []
        self.rl_normal = ParagraphStyle(
            "rl_normal", fontName="GuideSans", fontSize=9.5, leading=13.2, textColor=RL_TEXT, spaceAfter=4
        )
        self.rl_kicker = ParagraphStyle(
            "rl_kicker", fontName="GuideSans-Bold", fontSize=7.8, leading=10, textColor=RL_ACCENT, spaceBefore=3, spaceAfter=1
        )
        self.rl_h1 = ParagraphStyle(
            "rl_h1", fontName="GuideSans-Bold", fontSize=17.5, leading=21.5, textColor=RL_TEXT, spaceAfter=6
        )
        self.rl_h2 = ParagraphStyle(
            "rl_h2", fontName="GuideSans-Bold", fontSize=12, leading=15, textColor=RL_ACCENT, spaceBefore=9, spaceAfter=3.5
        )
        self.rl_bullet = ParagraphStyle(
            "rl_bullet", parent=self.rl_normal, leftIndent=14, firstLineIndent=-9, spaceAfter=2.5
        )
        self.rl_note_title = ParagraphStyle(
            "rl_note_title", fontName="GuideSans-Bold", fontSize=9.6, leading=12.5, textColor=RL_ACCENT, spaceAfter=2.5
        )
        self.rl_note_item = ParagraphStyle(
            "rl_note_item", fontName="GuideSans", fontSize=8.9, leading=12, textColor=RL_TEXT, leftIndent=10, firstLineIndent=-7, spaceAfter=1.8
        )
        self.rl_th = ParagraphStyle(
            "rl_th", fontName="GuideSans-Bold", fontSize=8.6, leading=11, textColor=colors.white, alignment=TA_LEFT
        )
        self.rl_td = ParagraphStyle(
            "rl_td", fontName="GuideSans", fontSize=8.4, leading=11.1, textColor=RL_TEXT, alignment=TA_LEFT
        )
        self.rl_td_bold = ParagraphStyle(
            "rl_td_bold", parent=self.rl_td, fontName="GuideSans-Bold"
        )
        self.rl_cap = ParagraphStyle(
            "rl_cap", fontName="GuideSans-Italic", fontSize=8.0, leading=10.2, textColor=RL_MUTED, alignment=TA_CENTER, spaceAfter=5
        )
        self.rl_brand = ParagraphStyle(
            "rl_brand", fontName="GuideSans-Bold", fontSize=16, leading=19, textColor=RL_TEXT, spaceAfter=1
        )
        self.rl_tag = ParagraphStyle(
            "rl_tag", fontName="GuideSans-Bold", fontSize=8.3, leading=10.5, textColor=RL_ACCENT
        )
        self.rl_cover_title = ParagraphStyle(
            "rl_cover_title", fontName="GuideSans-Bold", fontSize=27, leading=32, textColor=RL_TEXT, spaceAfter=4
        )
        self.rl_cover_sub = ParagraphStyle(
            "rl_cover_sub", fontName="GuideSans", fontSize=12.5, leading=16.5, textColor=RL_ACCENT, spaceAfter=9
        )
        self.rl_cover_foot = ParagraphStyle(
            "rl_cover_foot", fontName="GuideSans", fontSize=8.3, leading=11, textColor=RL_MUTED, alignment=TA_CENTER
        )

    def _rl_rich(self, item) -> str:
        if isinstance(item, tuple):
            return f"<b>{xml_escape(item[0])}</b>{xml_escape(item[1])}"
        return xml_escape(item)

    def _rl_img(self, path: Path, width_mm: float, max_h_mm: float = 135.0) -> RLImage:
        with PilImage.open(path) as im:
            iw, ih = im.size
        eff_w = width_mm
        if eff_w * ih / iw > max_h_mm:
            eff_w = max_h_mm * iw / ih
        eff_h = eff_w * ih / iw
        return RLImage(str(path), width=eff_w * rl_mm, height=eff_h * rl_mm)

    def cover(self) -> None:
        # DOCX cover
        hdr_tbl = self.doc.add_table(rows=1, cols=2)
        hdr_tbl.autofit = False
        set_borderless(hdr_tbl)
        c0, c1 = hdr_tbl.cell(0, 0), hdr_tbl.cell(0, 1)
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
        rb = p_brand.add_run("sergPlayer")
        rb.font.size = Pt(16)
        rb.font.bold = True
        rb.font.color.rgb = TEXT
        p_tag = c1.add_paragraph()
        p_tag.paragraph_format.space_after = Pt(0)
        rt_tag = p_tag.add_run("LG SMART TV (webOS) · ПОЛНАЯ ВЕРСИЯ 4.9.0")
        rt_tag.font.size = Pt(8.5)
        rt_tag.font.bold = True
        rt_tag.font.color.rgb = ACCENT

        self.doc.add_paragraph().paragraph_format.space_after = Pt(6)
        p_title = self.doc.add_paragraph()
        p_title.paragraph_format.space_after = Pt(4)
        rt = p_title.add_run("Руководство пользователя")
        rt.font.size = Pt(28)
        rt.font.bold = True
        rt.font.color.rgb = TEXT

        p_sub = self.doc.add_paragraph()
        p_sub.paragraph_format.space_after = Pt(9)
        rs = p_sub.add_run("Фильмы, сериалы, телевидение, поиск, умный пропуск заставок и торренты")
        rs.font.size = Pt(12.5)
        rs.font.color.rgb = ACCENT

        # PDF cover header
        icon_flow = self._rl_img(ICON_PATH, 18.0, 18.0) if ICON_PATH.exists() else RLParagraph("", self.rl_normal)
        brand_block = [
            RLParagraph("sergPlayer", self.rl_brand),
            RLParagraph("LG SMART TV (webOS) · ПОЛНАЯ ВЕРСИЯ 4.9.0", self.rl_tag),
        ]
        t_hdr = RLTable([[icon_flow, brand_block]], colWidths=[23 * rl_mm, 151 * rl_mm])
        t_hdr.setStyle(RLTableStyle([
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ("TOPPADDING", (0, 0), (-1, -1), 0),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ]))
        self.story.append(t_hdr)
        self.story.append(Spacer(1, 7 * rl_mm))
        self.story.append(RLParagraph("Руководство пользователя", self.rl_cover_title))
        self.story.append(RLParagraph("Фильмы, сериалы, телевидение, поиск, умный пропуск заставок и торренты", self.rl_cover_sub))

        self.para(
            "sergPlayer объединяет в одном удобном интерфейсе для телевизоров LG Smart TV витрину свежих "
            "фильмов и сериалов с трейлерами, ваши списки телеканалов с программой передач, серверы DLNA, "
            "сквозной поиск, умный пропуск заставок и превью, избранное и встроенное воспроизведение торрентов. "
            "Полная версия готова к работе сразу после установки.",
            space_after=7,
        )

        self.note_box(
            "Что нового и ключевые возможности версии 4.9.0",
            [
                ("Семейные профили и облачная синхронизация: ", "переключение профилей с аватарками прямо из верхней панели, синхронизация «Избранного», «Вы смотрели», прогресса серий и таймкодов между разными телевизорами."),
                ("Детский режим (16+) и PIN-код: ", "фильтрация каталогов и поиска от взрослого контента, PIN входа в профиль и защита от отключения детского режима."),
                ("Встроенный торрент-движок serg v1.91: ", "шифрование соединений (MSE/PE RC4), адаптивный кэш 40–80 МБ для ТВ с малым объёмом ОЗУ, защита от зависаний, плюс поддержка внешних Seedpipe и TorrServe."),
                ("Обновлённый плеер и внешние плееры: ", "подробное меню аудиодорожек (язык, озвучка, 5.1, кодек), 2-колоночная панель информации, стабильная таблица буферизации, умный пропуск заставок и запуск в Media Player, Pylon и Kodi."),
                ("Совместимость с webOS 3.5+ и телефон: ", "поддержка старых моделей LG Smart TV, плейлисты M3U / Xtream с EPG, DLNA, QR-код для телефона и резервные копии."),
            ],
        )

        self.shot("home.jpg", "Главный экран sergPlayer 4.9.0: верхняя панель навигации и подборки новинок с постерами", 162.0, 108.0)

        p_foot = self.doc.add_paragraph()
        p_foot.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_foot.paragraph_format.space_before = Pt(2)
        rf = p_foot.add_run("LG Smart TV (webOS 3.5+) · обычный пульт ДУ, Magic Remote (аэромышь и голос) и смартфон")
        rf.font.size = Pt(8.5)
        rf.font.color.rgb = MUTED
        self.story.append(Spacer(1, 2 * rl_mm))
        self.story.append(RLParagraph("LG Smart TV (webOS 3.5+) · обычный пульт ДУ, Magic Remote (аэромышь и голос) и смартфон", self.rl_cover_foot))

        self.page_break()

    def h1(self, kicker: str, title: str) -> None:
        pk = self.doc.add_paragraph()
        pk.paragraph_format.space_before = Pt(2)
        pk.paragraph_format.space_after = Pt(1)
        pk.paragraph_format.keep_with_next = True
        rk = pk.add_run(kicker.upper())
        rk.font.name = "Segoe UI"
        rk.font.size = Pt(8)
        rk.font.bold = True
        rk.font.color.rgb = ACCENT

        p = self.doc.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(5)
        p.paragraph_format.keep_with_next = True
        r = p.add_run(title)
        r.font.name = "Segoe UI"
        r.font.size = Pt(17.5)
        r.font.bold = True
        r.font.color.rgb = TEXT

        self.story.append(RLParagraph(xml_escape(kicker.upper()), self.rl_kicker))
        self.story.append(RLParagraph(xml_escape(title), self.rl_h1))

    def h2(self, title: str) -> None:
        p = self.doc.add_paragraph()
        p.paragraph_format.space_before = Pt(8)
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.keep_with_next = True
        r = p.add_run(title)
        r.font.name = "Segoe UI"
        r.font.size = Pt(12)
        r.font.bold = True
        r.font.color.rgb = ACCENT

        self.story.append(RLParagraph(xml_escape(title), self.rl_h2))

    def para(self, text: str, bold_prefix: str = "", space_after: float = 4.5) -> None:
        p = self.doc.add_paragraph()
        p.paragraph_format.space_after = Pt(space_after)
        if bold_prefix:
            rb = p.add_run(bold_prefix)
            rb.font.bold = True
            rb.font.color.rgb = TEXT
        p.add_run(text).font.color.rgb = TEXT

        rich = f"<b>{xml_escape(bold_prefix)}</b>{xml_escape(text)}" if bold_prefix else xml_escape(text)
        st = ParagraphStyle("rl_p_tmp", parent=self.rl_normal, spaceAfter=space_after)
        self.story.append(RLParagraph(rich, st))

    def bullets(self, items) -> None:
        for item in items:
            p = self.doc.add_paragraph()
            p.paragraph_format.left_indent = Mm(6)
            p.paragraph_format.first_line_indent = Mm(-3.5)
            p.paragraph_format.space_after = Pt(2.5)
            rb = p.add_run("•  ")
            rb.font.bold = True
            rb.font.color.rgb = ACCENT
            if isinstance(item, tuple):
                lead, rest = item
                rl = p.add_run(lead)
                rl.font.bold = True
                rl.font.color.rgb = TEXT
                p.add_run(rest).font.color.rgb = TEXT
            else:
                p.add_run(item).font.color.rgb = TEXT

            self.story.append(RLParagraph(f'<font color="#{ACCENT_HEX}"><b>•</b></font>  {self._rl_rich(item)}', self.rl_bullet))

    def note_box(self, title: str, items) -> None:
        # DOCX
        tbl = self.doc.add_table(rows=1, cols=1)
        tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        tbl.autofit = False
        tbl.columns[0].width = Mm(CONTENT_W_MM)
        cell = tbl.cell(0, 0)
        cell.width = Mm(CONTENT_W_MM)
        set_cell_shading(cell, ACCENT_SOFT_HEX)
        set_cell_margins(cell, top=95, bottom=95, left=160, right=130)
        set_callout_borders(tbl)
        prevent_row_split(tbl.rows[0])

        p0 = cell.paragraphs[0]
        p0.paragraph_format.space_after = Pt(2.5)
        rt = p0.add_run(title)
        rt.font.bold = True
        rt.font.size = Pt(9.8)
        rt.font.color.rgb = ACCENT

        rl_items = [RLParagraph(xml_escape(title), self.rl_note_title)]
        for idx, item in enumerate(items):
            p = cell.add_paragraph()
            p.paragraph_format.left_indent = Mm(4.5)
            p.paragraph_format.first_line_indent = Mm(-3)
            p.paragraph_format.space_after = Pt(1.8 if idx < len(items) - 1 else 0)
            r1 = p.add_run("• ")
            r1.font.bold = True
            r1.font.size = Pt(9)
            r1.font.color.rgb = ACCENT
            if isinstance(item, tuple):
                r_l = p.add_run(item[0])
                r_l.font.bold = True
                r_l.font.size = Pt(9)
                r_l.font.color.rgb = TEXT
                r_r = p.add_run(item[1])
                r_r.font.size = Pt(9)
                r_r.font.color.rgb = TEXT
            else:
                r2 = p.add_run(item)
                r2.font.size = Pt(9)
                r2.font.color.rgb = TEXT
            rl_items.append(RLParagraph(f'<font color="#{ACCENT_HEX}"><b>•</b></font> {self._rl_rich(item)}', self.rl_note_item))

        self.doc.add_paragraph().paragraph_format.space_after = Pt(3)

        rl_tbl = RLTable([[rl_items]], colWidths=[CONTENT_W_MM * rl_mm])
        rl_tbl.setStyle(RLTableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), RL_ACCENT_SOFT),
            ("LINEBEFORE", (0, 0), (0, -1), 2.5, RL_ACCENT),
            ("LEFTPADDING", (0, 0), (-1, -1), 10),
            ("RIGHTPADDING", (0, 0), (-1, -1), 9),
            ("TOPPADDING", (0, 0), (-1, -1), 7),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ]))
        self.story.append(KeepTogether([rl_tbl, Spacer(1, 3 * rl_mm)]))

    def table(self, headers, rows, widths_mm) -> None:
        # DOCX
        tbl = self.doc.add_table(rows=len(rows) + 1, cols=len(headers))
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
            set_cell_margins(c, top=80, bottom=80, left=110, right=110)
            p = c.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(text)
            r.font.bold = True
            r.font.size = Pt(8.8)
            r.font.color.rgb = WHITE

        rl_rows = [[RLParagraph(xml_escape(h), self.rl_th) for h in headers]]
        for r_idx, row_data in enumerate(rows):
            row = tbl.rows[r_idx + 1]
            prevent_row_split(row)
            bg = SURFACE_HEX if r_idx % 2 == 1 else "FFFFFF"
            rl_row = []
            for col_idx, val in enumerate(row_data):
                c = row.cells[col_idx]
                c.width = Mm(widths_mm[col_idx])
                c.vertical_alignment = WD_ALIGN_VERTICAL.TOP
                set_cell_shading(c, bg)
                set_cell_margins(c, top=70, bottom=70, left=110, right=110)
                p = c.paragraphs[0]
                p.paragraph_format.space_after = Pt(0)
                p.paragraph_format.line_spacing = 1.15
                if isinstance(val, tuple):
                    rl = p.add_run(val[0])
                    rl.font.bold = True
                    rl.font.size = Pt(8.6)
                    rl.font.color.rgb = TEXT
                    rr = p.add_run(val[1])
                    rr.font.size = Pt(8.6)
                    rr.font.color.rgb = TEXT
                    rl_row.append(RLParagraph(self._rl_rich(val), self.rl_td))
                else:
                    r = p.add_run(val)
                    r.font.size = Pt(8.6)
                    if col_idx == 0:
                        r.font.bold = True
                    r.font.color.rgb = TEXT
                    rl_row.append(RLParagraph(xml_escape(val), self.rl_td_bold if col_idx == 0 else self.rl_td))
            rl_rows.append(rl_row)

        self.doc.add_paragraph().paragraph_format.space_after = Pt(3)

        rl_tbl = RLTable(rl_rows, colWidths=[w * rl_mm for w in widths_mm], repeatRows=1)
        style_cmds = [
            ("BACKGROUND", (0, 0), (-1, 0), RL_ACCENT),
            ("GRID", (0, 0), (-1, -1), 0.5, RL_BORDER),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("VALIGN", (0, 0), (-1, 0), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 4.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5),
        ]
        for r_idx in range(len(rows)):
            if r_idx % 2 == 1:
                style_cmds.append(("BACKGROUND", (0, r_idx + 1), (-1, r_idx + 1), RL_SURFACE))
        rl_tbl.setStyle(RLTableStyle(style_cmds))
        self.story.append(rl_tbl)
        self.story.append(Spacer(1, 3 * rl_mm))

    def shot(self, filename: str, caption: str, width_mm: float = 160.0, max_h_mm: float = 128.0) -> None:
        img_path = resolve_shot(filename)
        with PilImage.open(img_path) as im:
            iw, ih = im.size
        eff_w = width_mm
        if eff_w * ih / iw > max_h_mm:
            eff_w = max_h_mm * iw / ih

        p_img = self.doc.add_paragraph()
        p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_img.paragraph_format.space_before = Pt(2)
        p_img.paragraph_format.space_after = Pt(2)
        p_img.paragraph_format.keep_with_next = True
        p_img.add_run().add_picture(str(img_path), width=Mm(eff_w))

        p_cap = self.doc.add_paragraph()
        p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_cap.paragraph_format.space_after = Pt(5)
        rc = p_cap.add_run(caption)
        rc.font.italic = True
        rc.font.size = Pt(8.3)
        rc.font.color.rgb = MUTED

        rl_img = self._rl_img(img_path, width_mm, max_h_mm)
        rl_img.hAlign = "CENTER"
        self.story.append(KeepTogether([Spacer(1, 1.5 * rl_mm), rl_img, Spacer(1, 1 * rl_mm), RLParagraph(xml_escape(caption), self.rl_cap)]))

    def shot_pair(self, left_file: str, left_cap: str, right_file: str, right_cap: str, max_h_mm: float = 72.0) -> None:
        tbl = self.doc.add_table(rows=2, cols=2)
        tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        tbl.autofit = False
        set_borderless(tbl)
        col_w = 85.0
        pic_w = 82.0
        for row in tbl.rows:
            prevent_row_split(row)
        rl_imgs = []
        rl_caps = []
        for col_idx, (fname, cap) in enumerate(((left_file, left_cap), (right_file, right_cap))):
            fpath = resolve_shot(fname)
            p_cell = tbl.cell(0, col_idx)
            p_cell.width = Mm(col_w)
            set_cell_margins(p_cell, top=20, bottom=20, left=30, right=30)
            p = p_cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_after = Pt(0)
            p.add_run().add_picture(str(fpath), width=Mm(pic_w))

            c_cell = tbl.cell(1, col_idx)
            c_cell.width = Mm(col_w)
            set_cell_margins(c_cell, top=10, bottom=30, left=30, right=30)
            cp = c_cell.paragraphs[0]
            cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
            cp.paragraph_format.space_after = Pt(0)
            rc = cp.add_run(cap)
            rc.font.italic = True
            rc.font.size = Pt(8.0)
            rc.font.color.rgb = MUTED

            img_rl = self._rl_img(fpath, pic_w, max_h_mm)
            img_rl.hAlign = "CENTER"
            rl_imgs.append(img_rl)
            rl_caps.append(RLParagraph(xml_escape(cap), self.rl_cap))

        self.doc.add_paragraph().paragraph_format.space_after = Pt(3)

        rl_tbl = RLTable([rl_imgs, rl_caps], colWidths=[87 * rl_mm, 87 * rl_mm])
        rl_tbl.setStyle(RLTableStyle([
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ("VALIGN", (0, 0), (-1, 0), "MIDDLE"),
            ("VALIGN", (0, 1), (-1, 1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 3),
            ("RIGHTPADDING", (0, 0), (-1, -1), 3),
            ("TOPPADDING", (0, 0), (-1, -1), 1),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
        ]))
        self.story.append(KeepTogether([rl_tbl, Spacer(1, 2 * rl_mm)]))

    def page_break(self) -> None:
        self.doc.add_page_break()
        self.story.append(RLPageBreak())

    def _pdf_page_chrome(self, canvas, doc_obj) -> None:
        if doc_obj.page == 1:
            return
        canvas.saveState()
        w, h = A4
        canvas.setFont("GuideSans", 8)
        canvas.setFillColor(RL_MUTED)
        canvas.drawRightString(w - 18 * rl_mm, h - 11 * rl_mm, "sergPlayer v4.9.0 · Руководство пользователя")
        canvas.setFont("GuideSans", 8.2)
        canvas.drawCentredString(w / 2.0, 10 * rl_mm, f"Стр. {doc_obj.page}")
        canvas.restoreState()

    def save(self) -> None:
        OUT_DOCX.parent.mkdir(parents=True, exist_ok=True)
        docx_target = OUT_DOCX
        try:
            self.doc.save(str(docx_target))
        except PermissionError:
            docx_target = ROOT / "docs" / "sergPlayer_rukovodstvo_v4.9.0_user.docx"
            self.doc.save(str(docx_target))
        print(f"Saved DOCX: {docx_target} ({docx_target.stat().st_size // 1024} KB)")

        pdf_doc = SimpleDocTemplate(
            str(OUT_PDF),
            pagesize=A4,
            leftMargin=18 * rl_mm,
            rightMargin=18 * rl_mm,
            topMargin=18 * rl_mm,
            bottomMargin=17 * rl_mm,
            title="sergPlayer v4.9.0 — Руководство пользователя",
            author="sergPlayer",
            subject="Руководство пользователя для LG Smart TV (webOS)",
        )
        pdf_doc.build(self.story, onFirstPage=self._pdf_page_chrome, onLaterPages=self._pdf_page_chrome)
        print(f"Saved PDF:  {OUT_PDF} ({OUT_PDF.stat().st_size // 1024} KB)")


def build_guide() -> None:
    g = GuideBuilder()
    g.cover()

    # 1. Возможности приложения
    g.h1("1. Возможности приложения", "Всё для кино, сериалов и ТВ в одном месте")
    g.para(
        "sergPlayer создан специально для большого экрана LG Smart TV: крупные постеры, чёткий текст, "
        "быстрая навигация стрелками пульта и минимум лишних нажатий. В полной сборке уже встроены все "
        "основные модули — они устанавливаются автоматически при первом запуске.",
    )
    g.bullets([
        ("Семейные профили и облачная синхронизация: ", "отдельные профили с аватарками, детский режим (16+ и PIN) и синхронизация «Избранного», «Вы смотрели», прогресса серий и таймкодов между разными телевизорами."),
        ("Свежие фильмы и сериалы: ", "стартовая витрина регулярно обновляется и распределяет новинки по жанрам и подборкам."),
        ("Трейлеры прямо из карточки: ", "можно быстро посмотреть ролик перед запуском фильма во встроенном плеере."),
        ("Торренты и внешние плееры: ", "встроенный движок serg v1.91 (с шифрованием MSE/PE RC4), поддержка Seedpipe и TorrServe, а также запуск видео в Media Player, Pylon и Kodi."),
        ("Умный пропуск заставок и главы: ", "автоматический пропуск заставок, повторов и титров с переходом к следующей серии, а также удобный редактор таймкодов."),
        ("Выбор озвучки, субтитров и качества: ", "детальное меню аудиодорожек с каналами и кодеком, автоприоритет русской озвучки и запоминание настроек для каждого сериала."),
        ("Телеканалы и домашние серверы: ", "поддержка плейлистов M3U / Xtream с программой передач и просмотр медиатеки с DLNA-серверов."),
        ("Избранное везде: ", "карточки из избранного помечаются звёздочкой в любых каталогах и в разделе «Вы смотрели»."),
    ])
    g.shot("catalog-grid.jpg", "Плиточный вид каталога: постеры, оценки, качество видео и настройка масштаба", 160.0)
    g.page_break()

    # 2. Установка и обновление
    g.h1("2. Установка и обновление", "Как установить sergPlayer на телевизор LG")
    g.para(
        "Приложение устанавливается в виде файла .ipk (в официальном магазине LG Content Store его нет). "
        "Есть два удобных способа — через Homebrew Channel (с автоматическими обновлениями) или через "
        "режим разработчика LG.",
    )
    g.h2("Способ 1 — через Homebrew Channel (рекомендуется)")
    g.bullets([
        ("1. ", "Откройте Homebrew Channel → Settings → Add Repository."),
        ("2. ", "Введите адрес репозитория: https://raw.githubusercontent.com/serg-2005/sergPlayer/hbchannel/repo.json (или короткую ссылку https://goo.su/ONR0guz — перед guz цифра ноль)."),
        ("3. ", "Сохраните изменения — sergPlayer появится в каталоге и будет обновляться автоматически."),
    ])
    g.h2("Способ 2 — через режим разработчика LG")
    g.bullets([
        ("1. Учётная запись LG. ", "Создайте бесплатный аккаунт на сайте разработчиков LG (webostv.developer.lge.com) и подтвердите почту."),
        ("2. Developer Mode на ТВ. ", "Установите приложение Developer Mode из магазина LG, войдите в него, включите Dev Mode Status (ТВ перезагрузится), затем снова откройте его и включите Key Server."),
        ("3. Установка через ПК. ", "Установите webOS Dev Manager, добавьте телевизор по IP-адресу (passphrase указан на экране Developer Mode) и установите файл .ipk."),
        ("4. Первый запуск. ", "Примите соглашение — полная версия сама установит встроенные модули и откроет главный экран."),
    ])
    g.note_box(
        "Обновления и срок действия Developer Mode",
        [
            "Приложение умеет само проверять новые версии при запуске (можно отключить в разделе «Настройки → О приложении») и показывать QR-код для скачивания или кнопку Homebrew Channel.",
            "Если вы ставили приложение через режим разработчика LG, раз в месяц открывайте Developer Mode на ТВ и нажимайте кнопку продления (EXTEND), чтобы телевизор не удалил программу по истечении таймера.",
            "Сам файл .ipk нельзя загрузить через экран «С телефона» — телефон используется только для плейлистов, модулей и резервных копий.",
        ],
    )
    g.page_break()

    # 3. Главный экран и каталоги
    g.h1("3. Главный экран и каталоги", "Верхняя панель меню, категории и режимы вида")
    g.para(
        "Основное меню расположено в верхней панели — так на экране остаётся больше места для постеров, "
        "а переключение разделов стало быстрее. В верхней панели доступны разделы «Главная», «Источники», "
        "«Поиск», «Настройки» и «Модули», а справа отображаются кнопка переключения семейного профиля, "
        "индикатор сети («● Онлайн» / «● Офлайн»), дата и часы.",
    )
    g.bullets([
        ("Ряды на Главной: ", "новинки кино, российские и зарубежные сериалы, мультфильмы, аниме, телешоу, юмор и подборки. В конце страницы всегда находятся «Избранное» и «Вы смотрели» (отдельный пункт «История» из меню убран)."),
        ("Переход ко всей категории: ", "в конце каждого горизонтального ряда добавлена карточка перехода — нажмите на неё, чтобы раскрыть все фильмы выбранной категории на одном экране."),
        ("Настройка порядка категорий: ", "кнопка «Категории» позволяет скрыть лишние ряды, поменять их местами или добавить свои подборки."),
        ("Плитка и список: ", "переключатель в верхней части каталога меняет режим отображения между плитками с постерами и подробным списком."),
        ("Масштаб постеров и текста: ", "кнопки A− и A+ позволяют отдельно регулировать размер плиток и шрифта; настройки запоминаются."),
        ("Звёздочка избранного: ", "каждый добавленный в избранное фильм или сериал помечается звёздочкой в любых каталогах и в «Вы смотрели»."),
    ])
    g.note_box(
        "Навигация с пульта на Главной",
        [
            "При загрузке витрины фокус сразу встаёт на первую карточку, а при возврате из карточки фильма — возвращается на прежнее место.",
            "Нажмите ↑ в верхнем ряду, чтобы перейти к верхней панели меню, или ←/→ для перемещения по рядам.",
        ],
    )
    g.page_break()

    # 4. Карточка фильма, трейлеры и серии
    g.h1("4. Карточка фильма и серии", "Выбор раздачи, фильтр источников, трейлеры и актёры")
    g.para(
        "При открытии фильма или сериала слева отображается список доступных вариантов просмотра (серии, "
        "качество, озвучки), а справа — постер, рейтинги, длительность, единое описание сюжета и актёры.",
    )
    g.shot("catalog-detail.jpg", "Карточка фильма: список раздач слева, «Трейлер», фильтр «Найдено в источниках» и актёры", 160.0)
    g.bullets([
        ("Кнопка «Трейлер»: ", "запускает трейлер фильма или сериала прямо во встроенном плеере с приоритетом русскоязычных роликов."),
        ("Фильтр «Найдено в источниках»: ", "удобная выпадающая кнопка позволяет оставить варианты только из нужного источника, не сдвигая описание вниз."),
        ("Сортировка раздач: ", "список автоматически сортируется так, чтобы более живые раздачи (с большим числом сидов) были выше."),
        ("Шрифт описания: ", "панели A− / A+ расположены на одном уровне над списком и над описанием; количество найденных элементов показано ниже."),
        ("Актёры с фото: ", "нажмите ОК на любом актёре, чтобы найти другие фильмы и сериалы с его участием."),
        ("Кнопка «Найти ещё»: ", "выполняет дополнительный поиск вариантов через подключённые поисковые модули, включая JacRed и Jackett."),
    ])
    g.page_break()

    # 5. Телевидение, плейлисты и DLNA
    g.h1("5. Телевидение, плейлисты и DLNA", "Каналы, папки групп, программа передач и домашняя сеть")
    g.para(
        "В разделе «Источники» собраны ваши плейлисты, каталоги и быстрый переход к локальным медиасерверам "
        "DLNA (NAS, ПК, роутер в той же домашней сети). Чтобы добавить свой список каналов, нажмите "
        "«Добавить источник» или отправьте файл с телефона.",
    )
    g.shot("add-source.jpg", "Добавление нового источника: название, адрес плейлиста и программа передач", 132.0, 92.0)
    g.shot_pair(
        "catalog-folders.jpg", "Группы каналов отображаются в виде папок",
        "catalog-split.jpg", "Список каналов с программой передач «Сейчас и далее»",
        max_h_mm=66.0,
    )
    g.bullets([
        ("Группы каналов: ", "если в плейлисте есть категории (Кино, Новости, Спорт, Детские), они автоматически отображаются папками."),
        ("Телепрограмма (EPG): ", "при наличии гида рядом с каналом показываются текущая и следующая передачи."),
        ("Локальные серверы DLNA: ", "кнопка DLNA находит медиасерверы в домашней сети и позволяет смотреть файлы напрямую с компьютера или NAS."),
        ("Управление источниками: ", "удерживайте ОК или нажмите Menu на карточке источника, чтобы сделать его стартовым; Зелёная кнопка обновляет список, Красная — удаляет."),
    ])
    g.page_break()

    # 6. Поиск, избранное и «Вы смотрели»
    g.h1("6. Поиск, избранное и «Вы смотрели»", "Сквозной поиск, постеры в выдаче и история")
    g.para(
        "Раздел «Поиск» ищет фильмы, сериалы и каналы сразу по подключённым источникам, каталогам и "
        "серверам JacRed. Выдача оформлена в едином стиле с постерами и компактной панелью инструментов "
        "над результатами.",
    )
    g.shot("search.jpg", "Экран поиска: единый стиль выдачи, постеры, фильтр источников и масштаб шрифта", 158.0, 108.0)
    g.bullets([
        ("Панель над результатами: ", "позволяет переключать вид (плитка / список), фильтровать по источнику через раскрывающийся список (по умолчанию «Все») и менять размер шрифта."),
        ("Голосовой ввод и телефон: ", "нажмите кнопку микрофона для голосового поиска с Magic Remote либо кнопку «С телефона», чтобы набрать длинное название на смартфоне."),
        ("Настоящая история запросов: ", "под строкой поиска хранятся только ваши реальные последние запросы — их можно повторить в одно нажатие."),
        ("«Избранное» и «Вы смотрели»: ", "оба ряда находятся внизу Главной. В «Вы смотрели» сохраняется прогресс сериалов, а карточки из избранного отмечены звёздочкой."),
    ])
    g.page_break()

    # 7. Семейные профили, детский режим и облачная синхронизация
    g.h1("7. Профили, детский режим и облако", "Создание профилей и подключение других ТВ в семейную группу")
    g.para(
        "В версии 4.9.0 появились семейные профили с облачной синхронизацией. Управление профилями "
        "вынесено прямо в верхнюю панель меню (справа, рядом с часами), чтобы каждый член семьи мог "
        "быстро переключиться на свой профиль со своими избранными фильмами, историей и прогрессом серий.",
    )
    g.h2("Как создать и настроить профиль")
    g.bullets([
        ("1. Откройте меню профилей: ", "нажмите на иконку текущего профиля в верхней панели меню (справа, рядом с часами)."),
        ("2. Создайте профиль: ", "выберите «Добавить профиль» и введите имя — сразу откроется окно «Редактировать профиль» (для настройки существующего выберите «Редактировать профиль»)."),
        ("3. Внешний вид и запуск: ", "задайте «Имя» и «Иконку» (аватар), а в пункте «Профиль при запуске» выберите «Спрашивать», «Последний выбранный» или конкретный профиль."),
        ("4. Детский режим (16+) и PIN: ", "включите «Детский профиль», чтобы скрыть взрослый контент 16+ на витрине, в каталогах и поиске. При желании задайте «PIN входа в профиль» (4 цифры) и «PIN защиты от изменений» (в разделе «Безопасность», защищает настройки и отключение детского режима; при выключении детского режима приложение предложит сразу снять этот PIN)."),
    ])
    g.h2("Как включить облако и подключить другой ТВ в семейную группу")
    g.bullets([
        ("1. Включите облако на первом ТВ: ", "откройте Профиль → Редактировать профиль → Облачная синхронизация → «Подключить облачную синхронизацию» → «Создать новое облако». В разделе «Что синхронизировать» выберите нужные пункты: «Избранное», «История и таймкоды», «Пропуски интро», «Дорожки и субтитры», «Витрина и порядок категорий»."),
        ("2. Создайте 4-значный код на первом ТВ: ", "в разделе «Облачная синхронизация» нажмите «Создать код привязки» — на экране появится одноразовый 4-значный код (3 попытки ввода, код сгорает сразу после успешного подключения)."),
        ("3. Подключите второй ТВ: ", "на втором телевизоре откройте Профиль → Редактировать профиль → Облачная синхронизация → «Подключить облачную синхронизацию» → «Подключиться к облаку по быстрому подключению» и введите 4-значный код. Профили, избранное, история, прогресс серий и таймкоды загрузятся автоматически."),
        ("4. Удалённый ТВ или переустановка (код восстановления): ", "на первом ТВ нажмите «Показать код восстановления» и сохраните 16-символьный код. На другом ТВ выберите «Подключиться к облаку по коду восстановления» и введите его. Управлять привязанными ТВ можно в разделе «Подключённые устройства»."),
    ])
    g.note_box(
        "Продолжение просмотра на другом телевизоре",
        [
            "Начните смотреть фильм или сериал на одном ТВ — на другом телевизоре в этой же семейной группе карточка появится в «Вы смотрели», а при запуске серии или фильма плеер предложит продолжить с сохранённого момента.",
            "Прогресс серий ведётся раздельно для каждой серии и каждого профиля — новые профили не наследуют чужие отметки просмотра.",
        ],
    )
    g.page_break()

    # 8. Управление с телефона и резервная копия
    g.h1("8. Управление с телефона и резервная копия", "Передача файлов и перенос настроек по QR-коду")
    g.para(
        "В разделах «Источники», «Поиск» и «Модули» доступна кнопка «С телефона». Отсканируйте QR-код "
        "камерой смартфона (телефон и телевизор должны быть в одной Wi-Fi сети) — откроется удобная "
        "веб-страница без установки дополнительных приложений на телефон.",
    )
    g.shot("phone-page.jpg", "Страница для смартфона: поиск, плейлисты, модули и резервная копия", 70.0, 86.0)
    g.table(
        ["Вкладка на телефоне", "Что можно сделать"],
        [
            ("Плейлисты и поиск", "Отправить поисковый запрос на экран ТВ, вставить ссылку на плейлист или загрузить готовый файл с телефона."),
            ("Модули", "Установить дополнительные модули (.zip) или темы оформления."),
            ("Резервная копия", "Сохранить и восстановить настройки (включая пропуск заставок и субтитры), источники, избранное, историю, прогресс сериалов и свои скины."),
        ],
        [52.0, 122.0],
    )
    g.note_box(
        "Полезно знать",
        [
            "Страница с телефона работает только пока на экране телевизора открыто окно с QR-кодом.",
            "Перед переустановкой приложения или переходом на другой телевизор сохраните резервную копию на смартфон — восстановление займёт несколько секунд.",
        ],
    )
    g.page_break()

    # 9. Плеер, главы, озвучка и субтитры
    g.h1("9. Плеер, торренты, звук и субтитры", "Управление просмотром, дорожки и внешние плееры")
    g.para(
        "Кнопки управления плеером крупные и имеют понятные подписи. Панель автоматически скрывает кнопки, "
        "которые не нужны для текущего видео (например, «Пред.» / «След.» для одиночного фильма, «Главы» "
        "при отсутствии глав, «Аудио» или «Субтитры» без дополнительных дорожек).",
    )
    g.shot("player.jpg", "Плеер: крупные кнопки с подписями, «Главы», «Заставка» и бейдж источника", 158.0, 92.0)
    g.shot_pair(
        "player-audio-dialog.jpg", "Меню аудиодорожек с языком, озвучкой, каналами и кодеком",
        "player-subtitles-dialog.jpg", "Меню субтитров с разделением на форсированные и полные",
        max_h_mm=60.0,
    )
    g.bullets([
        ("Обновлённое меню аудиодорожек: ", "показывает код языка (RU/EN), название озвучки, схему каналов (5.1 / 2.0) и кодек (Dolby Digital, DTS, AAC). По умолчанию автоматически выбирается русская дорожка, а ручной выбор запоминается для следующих серий сериала."),
        ("Инфо о потоке и буферизация: ", "панель информации («Инфо» / Info) разбита на 2 столбца и целиком помещается на экран; окно буферизации торрента использует фиксированную сетку показателей (прогресс, кэш, скорость, сиды), чтобы цифры не сдвигали текст."),
        ("Главы и режимы экрана: ", "кнопка «Главы» открывает быстрый переход по главам файла; кнопка «Формат» переключает режимы масштабирования, включая просмотр без чёрных полос."),
        ("Торрент-движки (serg, Seedpipe, TorrServe): ", "встроенный движок serg v1.91 работает «из коробки» с шифрованием MSE/PE RC4, адаптивным лимитом кэша 40 МБ для ТВ с малым объёмом ОЗУ и защитой от зависаний. Дополнительно поддерживаются внешние Seedpipe и TorrServe с настройкой приоритета."),
        ("Внешние плееры: ", "видео можно открыть в системном Media Player LG, Pylon, Kodi или браузере ТВ — разово кнопкой «Внешний плеер» либо постоянно через «Настройки → Воспроизведение → Проигрыватель». После закрытия внешнего плеера sergPlayer возвращается сам."),
    ])
    g.shot_pair(
        "player-sub-settings.jpg", "Настройки субтитров с живым предпросмотром и цветными кнопками",
        "player-chapters.jpg", "Список глав внутри видеофайла",
        max_h_mm=60.0,
    )
    g.table(
        ["Параметр субтитров", "Диапазон и шаг", "По умолчанию", "Назначение"],
        [
            ("Размер шрифта (A− / A+)", "60% – 200% (шаг 10%)", "100%", "Делает текст крупнее или компактнее."),
            ("Междустрочный интервал", "100% – 220% (шаг 10%)", "130%", "Расстояние между строками."),
            ("Положение (снизу)", "2% – 40% (шаг 2%)", "6%", "Высота субтитров над краем экрана."),
            ("Задержка (− / +)", "−30,0 с – +30,0 с (шаг 0,5 с)", "0 с", "Синхронизация с речью."),
            ("Фон подложки", "0% – 90% (шаг 10%)", "60%", "Прозрачность тёмной плашки."),
            ("Цвет текста", "Белый / Жёлтый / Голубой / Зелёный", "Белый", "Кнопки окрашены в цвет текста."),
        ],
        [44, 44, 24, 62],
    )
    g.page_break()

    # 10. Умный пропуск заставок, превью и редактор
    g.h1("10. Умный пропуск заставок и превью", "Автоматический пропуск и ручной редактор таймкодов")
    g.para(
        "Во время просмотра сериалов и аниме плеер автоматически находит вступительную заставку, повторы "
        "(«Ранее в сериале») и финальные титры. Перед пропуском появляется кнопка «Отмена», которая плавно "
        "заполняется цветом: если не нажимать её, пропуск (или переход к следующей серии в титрах) сработает сам.",
    )
    g.note_box(
        "Откуда берутся таймкоды и почему в российских сериалах нужен ручной режим",
        [
            "Сначала плеер ищет главы, вшитые в сам видеофайл — они наиболее точны именно для этой раздачи.",
            "Если глав нет, используются открытые базы таймкодов (включая базу для аниме). Они наполняются преимущественно международным сообществом, поэтому лучше всего работают на зарубежных сериалах.",
            "В 1-й серии 1-го сезона превью автоматически не пропускается. В 1-й серии нового сезона (2-го и далее) время на отмену увеличивается в 3 раза. При перемотке назад автопропуск повторно не мешает.",
        ],
    )
    g.h2("Ручной редактор «Заставка» прямо в плеере")
    g.para(
        "Для российских сериалов, редких раздач или случаев со смещёнными метками нажмите кнопку «Заставка» "
        "на нижней панели плеера. Откроется полупрозрачное окно поверх видео — заданные интервалы сохраняются "
        "для всего сериала и имеют приоритет выше автоматических баз.",
    )
    g.shot("player-intro-editor.jpg", "Окно настройки пропуска: переключатель «Заставка / Превью», таймкоды 00:00, перемотка и тест", 158.0, 96.0)
    g.bullets([
        ("Переключатель «Заставка | Превью»: ", "стрелки ←/→ в верхнем ряду мгновенно переключают вкладку; зелёная точка показывает, что интервал уже сохранён."),
        ("Выбор начала и конца: ", "по умолчанию стоят нули (00:00). Нажимайте «Задать текущую позицию», регулируйте стрелками −/+ (при удержании шаг ускоряется) или нажмите на сам таймкод для ручного ввода."),
        ("Навигация по кадрам: ", "кнопки −30 / −10 / −5 / Пауза / +5 / +10 / +30 с позволяют найти точный кадр, не закрывая окно."),
        ("«Запустить тест» и «Сохранить»: ", "кнопка теста отматывает видео на 25 секунд до начала интервала и показывает, как сработает плашка пропуска; «Сбросить» очищает текущую вкладку."),
    ])
    g.shot("settings-playback.jpg", "Настройки → Воспроизведение: параметры умного пропуска заставок и превью", 152.0, 76.0)
    g.page_break()

    # 11. Модули, торрент-движки, JacRed и Jackett
    g.h1("11. Модули, торренты и поисковики", "Вложенная структура раздела, движки и JacRed / Jackett")
    g.para(
        "Раздел «Модули» построен по понятной вложенной навигации: отдельно сгруппированы сведения об "
        "установленных модулях, управление активными расширениями и настройка торрент-движков.",
    )
    g.shot("modules.jpg", "Корень раздела «Модули»: установленные модули, управление и способы установки", 158.0, 88.0)
    g.shot_pair(
        "modules-manage.jpg", "Управление модулями (настройки JacRed, Jackett, Filmix и др.)",
        "modules-jacred.jpg", "Настройки поисковика JacRed внутри модуля",
        max_h_mm=66.0,
    )
    g.bullets([
        ("Об установленных модулях: ", "вложенные подразделы «Движки» (включая встроенный торрент-движок serg), «Парсеры», «Плагины» и «Скины» с версией и статусом каждого модуля."),
        ("Управление торрент-движками: ", "настройка встроенного движка serg (шифрование MSE/PE, диагностика), подключение внешних Seedpipe и TorrServe, а также порядок их приоритета (↑ / ↓)."),
        ("Как подключить JacRed / Jackett: ", "откройте «Управление модулями», выберите нужный поисковик, укажите адрес сервера (в JacRed можно несколько через запятую) и при необходимости API-ключ."),
    ])
    g.page_break()

    # 12. Настройки и оформление
    g.h1("12. Настройки и оформление", "Упрощённые вкладки, темы и быстрые переключатели")
    g.para(
        "Раздел «Настройки» разделён на пять понятных вкладок (управление профилями вынесено в верхнюю "
        "панель меню). Все булевые параметры переключаются одним нажатием с наглядным индикатором "
        "(«● Включено» / «● Выключено»).",
    )
    g.shot("settings.jpg", "Настройки → Интерфейс: быстрые переключатели, «Анимации» выключены по умолчанию", 158.0, 92.0)
    g.table(
        ["Вкладка настроек", "Что находится внутри"],
        [
            ("Общие", "Язык интерфейса (русский / английский) и часовой пояс для часов и телепрограммы."),
            ("Воспроизведение", "Выбор проигрывателя (встроенный, внешний или «Спрашивать каждый раз»), пропуск заставок и превью, время ожидания кнопки «Отмена», задержка ×3 для 1-й серии нового сезона и минимальная длительность заставки."),
            ("Интерфейс", "Масштаб интерфейса, выбор клавиатуры (системная webOS или встроенная), заставка OLED, 10 тем оформления, акцентный цвет и переключатель «Анимации» (по умолчанию выключен для более быстрой работы на ТВ)."),
            ("Источники и данные", "Адреса EPG, обновление всех источников, очистка кэша, создание и восстановление резервной копии."),
            ("О приложении", "Версия (4.9.0), проверка обновлений (включая автопроверку при запуске), диагностика, обратная связь, лицензии и сброс настроек."),
        ],
        [44.0, 130.0],
    )
    g.shot_pair(
        "skin-gallery.jpg", "Встроенные темы оформления (скины)",
        "screensaver.jpg", "Тёмная OLED-заставка с часами",
        max_h_mm=60.0,
    )
    g.page_break()

    # 13. Пульт ДУ, поддержка и частые вопросы
    g.h1("13. Пульт и поддержка", "Горячие кнопки, обратная связь и ответы на вопросы")
    g.table(
        ["Кнопка на пульте", "Назначение"],
        [
            ("Стрелки (↑ ↓ ← →)", "Перемещение по меню и карточкам; в плеере ←/→ перематывают видео, ↓ открывает нижнюю панель кнопок, ↑ возвращает к полосе времени."),
            ("ОК (Центр)", "Открыть элемент или подтвердить; долгое удержание ОК на карточке добавляет в «Избранное», на источнике — открывает меню действий."),
            ("Назад (Back)", "Вернуться на предыдущий экран, закрыть всплывающее окно или выйти из плеера."),
            ("Menu / Info", "Меню источника в каталоге; во время просмотра — панель информации о видео и потоке."),
            ("Красная / Зелёная (в источниках)", "Красная — удалить источник; Зелёная — обновить список."),
            ("Цветные кнопки (в плеере)", "Красная — Избранное; Зелёная — аудиодорожка; Жёлтая — субтитры; Синяя — качество видео."),
            ("CH+ / CH−", "Переключение каналов или серий; в длинных списках — быстрая прокрутка."),
        ],
        [56.0, 118.0],
    )
    g.shot("feedback.jpg", "Настройки → О приложении → Обратная связь: Telegram @sergplayer_bot", 118.0, 74.0)
    g.h2("Ответы на частые вопросы")
    g.table(
        ["Ситуация", "Как решить"],
        [
            ("Автопропуск не срабатывает на российском сериале", "Откройте кнопку «Заставка» на панели плеера и один раз задайте интервалы вручную — они сохранятся для всех серий этого сериала."),
            ("Включены субтитры, но диалоги не переводятся", "Первые дорожки часто бывают «форсированными» (только надписи). Выберите полную дорожку ниже по списку в меню субтитров."),
            ("Не работает «Найти ещё» через JacRed / Jackett", "Проверьте в «Модули → Управление модулями», что указаны верный адрес сервера и ключ доступа, а сервер запущен."),
            ("При перемотке торрента картинка долго готовится", "В версии 4.9.0 встроенный движок serg v1.91 получил защиту от зависаний и адаптивный кэш. Если задержка остаётся, проверьте число сидов или попробуйте переключиться на Seedpipe / TorrServe."),
            ("Через месяц приложение пропало с ТВ", "Истёк таймер Developer Mode LG. Продлите сессию, переустановите .ipk и при необходимости восстановите резервную копию с телефона."),
            ("Хочу более плавные анимации меню", "Включите «Настройки → Интерфейс → Анимации» (в 4.7.0 по умолчанию выключены для скорости)."),
        ],
        [58.0, 116.0],
    )

    g.save()


if __name__ == "__main__":
    build_guide()
