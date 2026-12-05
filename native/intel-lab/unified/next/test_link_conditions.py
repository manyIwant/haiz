import unittest

import numpy as np

from link_conditions import targets


class LinkTargetsTest(unittest.TestCase):
    def test_two_conditions_supervise_only_their_own_actions(self):
        offsets=np.array([[i,i+1] for i in range(10)])
        row={"frames":[
            {"role":"task","s":0,"e":4,"fields":[{"type":"condition","s":0,"e":2},{"type":"action","s":2,"e":3}]},
            {"role":"task","s":5,"e":10,"fields":[{"type":"action","s":5,"e":6},{"type":"condition","s":7,"e":10}]},
        ]}
        target=targets(row,{"offsets":offsets})
        self.assertEqual(target["y"].sum(axis=0).tolist(),[2,2,2,2,2,2])
        self.assertTrue(target["pairs"][0,2])
        self.assertTrue(target["pairs"][7,5])
        self.assertFalse(target["pairs"][0,5])
        self.assertFalse(target["pairs"][7,2])
        self.assertTrue(target["cross"][7,2])

    def test_plain_tasks_no_positive_conditional_label(self):
        offsets=np.array([[i,i+1] for i in range(3)])
        row={"frames":[{"role":"task","s":0,"e":3,"fields":[{"type":"action","s":0,"e":1}]}]}
        target=targets(row,{"offsets":offsets})
        self.assertFalse(target["y"].any())
        self.assertFalse(target["pairs"].any())


if __name__=="__main__":
    unittest.main()
