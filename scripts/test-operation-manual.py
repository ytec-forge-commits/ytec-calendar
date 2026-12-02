"""Exercise generated manual links and page numbering, not source strings."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]


class ManualContract(unittest.TestCase):
    def check_manual(self, language):
        script = ROOT / "scripts" / ("generate-operation-manual.py" if language == "ja" else "generate-operation-manual-en.py")
        self.assertTrue(script.is_file(), "English manual generator is required")
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / "manual.pdf"
            result = subprocess.run([sys.executable, str(script), "--output", str(output)], capture_output=True)
            self.assertEqual(result.returncode, 0, "Manual generation failed")
            reader = PdfReader(output)
            links = {str(a.get_object().get("/A", {}).get("/URI", "")) for page in reader.pages for a in page.get("/Annots", [])}
            self.assertIn("https://ytec.cloudfree.jp/forge/contact/", links)
            official = "https://ytec.cloudfree.jp/forge/" + ("projects/koyomado/" if language == "ja" else "en/projects/koyomado/")
            self.assertIn(official, links)
            pages_by_section = {}
            for index, page in enumerate(reader.pages[1:], 2):
                content = page.extract_text()
                self.assertIn(f"{index} / {len(reader.pages)}", content)
                for section in ("LANGUAGE AND VIEWS", "QUICK TOOLS"):
                    if section in content.splitlines():
                        pages_by_section[section] = (page, content)
            version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
            self.assertIn(version, reader.pages[0].extract_text())
            localized_titles = {
                "ja": ("表示言語・カレンダー表示を切り替える", "検索・ひな型・ミニ表示を使う"),
                "en": ("Language, calendar views and window placement", "Search, templates and Mini view"),
            }[language]
            for section, title, screenshots in zip(
                ("LANGUAGE AND VIEWS", "QUICK TOOLS"), localized_titles, (3, 4)
            ):
                self.assertIn(section, pages_by_section)
                page, content = pages_by_section[section]
                self.assertIn(title, " ".join(content.split()))
                self.assertEqual(len(page.images), screenshots)
            recovery = reader.pages[-1]
            text = recovery.extract_text()
            self.assertIn("1.1.4", text)
            self.assertIn("再読み込み", text)
            self.assertIn("10秒間隔" if language == "ja" else "10-second intervals", text)
            self.assertIn("最大3回" if language == "ja" else "up to three times", text)
            self.assertGreaterEqual(len(recovery.images), 2, "Both retry states need screenshots")

    def test_japanese_manual_has_working_contact_link(self):
        self.check_manual("ja")

    def test_english_manual_has_working_contact_link(self):
        self.check_manual("en")


if __name__ == "__main__":
    unittest.main()
