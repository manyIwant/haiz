"""Photo preprocessing for class notes, deterministic and cheap (OpenCV only, no model).

prep(bgr) -> (image for OCR, H) where H maps OCR-image pixels back to the original photo (3×3).
Steps, each one optional and each one reported in `info`:
  1. board   : dark background with light strokes (blackboard) → invert to dark-on-light
  2. page    : the largest bright quadrilateral that covers ≥ 25 % of the photo → perspective-correct it
  3. flatten : divide by a blurred background estimate, which removes gradients and soft shadows
The steps never invent pixels: glare that has burnt out the ink stays burnt out.
"""
import cv2
import numpy as np


def order(pts):
    s = pts.sum(1); d = np.diff(pts, axis=1).ravel()
    return np.float32([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]])


def find_page(gray):
    h, w = gray.shape
    small = cv2.resize(gray, (w // 4, h // 4))
    _, th = cv2.threshold(cv2.GaussianBlur(small, (5, 5), 0), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    th = cv2.morphologyEx(th, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    cs, _ = cv2.findContours(th, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cs:
        return None
    c = max(cs, key=cv2.contourArea)
    area = cv2.contourArea(c)
    if area < 0.25 * small.size or area > 0.97 * small.size:
        return None
    hull = cv2.convexHull(c)
    for eps in (0.02, 0.03, 0.05, 0.08):
        ap = cv2.approxPolyDP(hull, eps * cv2.arcLength(hull, True), True)
        if len(ap) == 4:
            q = order(ap.reshape(4, 2).astype(np.float32) * 4)
            return q if plausible(q, cv2.contourArea(hull) * 16) else None
    return None


def plausible(q, hull_area):
    """a real page: four distinct corners, convex, each corner 60–120°, and the quad covers the bright blob"""
    sides = [np.linalg.norm(q[(i + 1) % 4] - q[i]) for i in range(4)]
    if min(sides) < 0.2 * max(sides):
        return False
    for i in range(4):
        a, b = q[i - 1] - q[i], q[(i + 1) % 4] - q[i]
        ang = np.degrees(np.arccos(np.clip(a @ b / (np.linalg.norm(a) * np.linalg.norm(b)), -1, 1)))
        if not 60 <= ang <= 120:
            return False
    area = cv2.contourArea(q.reshape(-1, 1, 2))
    return 0.85 <= area / max(hull_area, 1) <= 1.15


def prep(bgr, steps=("board", "page", "flatten")):
    info = {}
    H = np.eye(3, dtype=np.float64)
    img = bgr
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if "board" in steps:
        med = float(np.median(gray))
        bright = float((gray > med + 60).mean())
        if med < 100 and bright < 0.2:
            info["board"] = True
            img = 255 - img
            gray = 255 - gray
    if "page" in steps and not info.get("board"):
        q = find_page(gray)
        if q is not None:
            wt = int(max(np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[2] - q[3])))
            ht = int(max(np.linalg.norm(q[3] - q[0]), np.linalg.norm(q[2] - q[1])))
            dst = np.float32([[0, 0], [wt, 0], [wt, ht], [0, ht]])
            P = cv2.getPerspectiveTransform(q, dst)
            img = cv2.warpPerspective(img, P, (wt, ht), borderMode=cv2.BORDER_REPLICATE)
            H = np.linalg.inv(P)
            info["page"] = [[round(float(x), 1), round(float(y), 1)] for x, y in q]
    if "flatten" in steps:
        f = img.astype(np.float32)
        k = max(31, (min(img.shape[:2]) // 12) | 1)
        bg = cv2.morphologyEx(img, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
        bg = cv2.GaussianBlur(bg, (k, k), 0).astype(np.float32)
        out = np.clip(f / np.maximum(bg, 1) * 235, 0, 255)
        img = out.astype(np.uint8)
        info["flatten"] = True
    return img, H, info


def map_back(H, pts):
    p = np.float32(pts).reshape(-1, 1, 2)
    return cv2.perspectiveTransform(p, H).reshape(-1, 2)
