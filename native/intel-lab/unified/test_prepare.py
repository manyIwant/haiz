from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from prepare import prepare


class HistoryFixtureTest(unittest.TestCase):
    def compile(self, rows, **options):
        with TemporaryDirectory() as temporary:
            fixture = Path(temporary) / "fixture.tsv"
            fixture.write_text("\n".join("\t".join(row) for row in rows) + "\n", encoding="utf-8")
            return prepare(fixture, len(rows), **options)

    def test_reference_registers_task_even_with_custom_categories(self):
        rows = [
            ("first", "thread", "普通通知", "standard", "teacher:物理", "no", "物理", "T a:交回 o:红色测量夹"),
            ("next", "thread", "复查", "standard", "teacher:物理", "first", "物理", "C x:红色测量夹的交回 n:取消"),
        ]
        prior, follow = self.compile(rows)
        self.assertEqual(prior["events"], [])
        self.assertEqual(follow["target"], "event-first")
        self.assertEqual(follow["events"][0]["id"], follow["target"])
        self.assertEqual(follow["events"][0]["title"], "红色测量夹")
        _, legacy = self.compile(rows, legacy_category_history=True)
        self.assertEqual(legacy["events"], [])
        self.assertEqual(legacy["target"], follow["target"])

    def test_reference_must_point_to_prior_event_in_same_thread(self):
        rows = [
            ("first", "different", "连续消息", "standard", "teacher", "no", "-", "T a:交回 o:红色测量夹"),
            ("next", "thread", "复查", "standard", "teacher", "first", "-", "C x:红色测量夹的交回 n:取消"),
        ]
        with self.assertRaisesRegex(ValueError, "Unknown prior history target"):
            self.compile(rows)


if __name__ == "__main__":
    unittest.main()
