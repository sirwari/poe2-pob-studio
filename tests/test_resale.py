import unittest
from unittest.mock import patch

from poe2_pob_studio.resale import solve, comparable


class ResaleTests(unittest.TestCase):
    def setUp(self):
        self.item = {"counts": {"Prefix": 1, "Suffix": 1}, "rarity": "rare"}
        self.weights = {"A": ("Prefix", 2), "B": ("Suffix", 1)}
        self.values = {("rare", False): 10, ("rare", True): 22}

    def evaluate(self, budget=3):
        return solve(self.item, self.weights, "A", 1, {"Exalt": 1}, budget, 3, self.values)

    def test_lower_tier_blocks_second_attempt(self):
        # A high hits 1/3, A low blocks 1/3, B permits a 1/2 second roll.
        result = self.evaluate()
        self.assertAlmostEqual(result["chance"], 1/3 + 1/3 * .5)
        self.assertAlmostEqual(result["spend"], 1 + 1/3)
        self.assertAlmostEqual(result["net"], 16 - 4/3)
        self.assertAlmostEqual(result["after_miss"]["Sell"], .5)

    def test_downside_distribution_and_penalty(self):
        result = self.evaluate(1)
        self.assertAlmostEqual(result["loss_chance"], 2/3)
        self.assertEqual(result["worst_net"], 9)
        self.assertEqual(result["best_net"], 21)
        self.assertAlmostEqual(sum(result["outcomes"].values()), 1)
        stop = solve(self.item, self.weights, "A", 1, {"Exalt":1}, 1, 1, self.values, 70)
        self.assertEqual(stop["action"], "Sell")

    def test_stop_and_budget(self):
        self.assertEqual(self.evaluate(0)["action"], "Sell")
        self.assertAlmostEqual(self.evaluate(1)["net"], 13)
        self.values["rare", True] = 12
        self.assertEqual(self.evaluate()["action"], "Sell")

    def test_full_suffix(self):
        self.item["counts"]["Suffix"] = 3
        self.assertAlmostEqual(self.evaluate()["chance"], .5)

    def test_choose_regal_over_augment(self):
        self.item = {"counts": {"Prefix": 1, "Suffix": 0}, "rarity": "magic"}
        self.values.update({("magic", False): 10, ("magic", True): 15})
        result = solve(self.item, self.weights, "A", 1, {"Regal": 1, "Augment": .1},
                       2, 1, self.values)
        self.assertEqual(result["action"], "Regal")

    @patch("poe2_pob_studio.resale.get_valid_access_token", return_value="sample")
    @patch("poe2_pob_studio.resale.exchange_rates", return_value={"divine": 10, "exalted": 1})
    @patch("poe2_pob_studio.resale.trade_request")
    def test_market(self, request, rates, token):
        rows = [{"listing": {"account": {"name": name}, "price": {"currency": cur, "amount": amt}}}
                for name, cur, amt in [("a","exalted",1),("a","exalted",2),
                                       ("b","divine",1),("c","exalted",12)]]
        request.side_effect = [{"id":"q","result":["id"]},{"result":rows}]
        result = comparable("Test League", "Test Ring", "rare", [])
        self.assertEqual(result["ex"], 10)
        self.assertEqual(len(result["asks"]), 3)
