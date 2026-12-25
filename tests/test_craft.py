import unittest
from unittest.mock import patch

from poe2_pob_studio import craft


class CraftTests(unittest.TestCase):
    def setUp(self):
        rows = [("Prefix", "Life", "+(40-59) to maximum Life"),
                ("Prefix", "Mana", "+(40-59) to maximum Mana"),
                ("Suffix", "Cold", "+(26-30)% to Cold Resistance")]
        mods = [(dict(side=side, group=group, text=line, level=10), [("ring", 1)])
                for side, group, line in rows]
        fixture = patch.object(craft, "catalogue", return_value=({"Ruby Ring": {"ring"}}, mods))
        fixture.start()
        self.addCleanup(fixture.stop)
        self.item = "Ruby Ring\nItem Level: 80\n+50 to maximum Life\n+42 to maximum Mana"

    def test_magic_limits(self):
        result = craft.plan(self.item)
        self.assertEqual([s["action"] for s in result["steps"]], ["Transmute", "Regal"])
        self.assertEqual(result["level"], 80)

    def test_budget(self):
        result = craft.plan(self.item+"\n+30% to Cold Resistance", budget=1.2, prices={"Base": 1})
        self.assertEqual([s["action"] for s in result["steps"]], ["Transmute", "Augment"])
        self.assertEqual(len(result["deferred"]), 1)
        self.assertEqual(result["minimum"], 1.2)

    def test_reject(self):
        for text in [self.item+"\nCorrupted", "Rarity: Unique\n"+self.item]:
            with self.assertRaises(ValueError):
                craft.plan(text)
        with self.assertRaises(ValueError):
            craft.plan(self.item, budget=-1)
        self.assertFalse(craft.pool("Ruby Ring", 9))
