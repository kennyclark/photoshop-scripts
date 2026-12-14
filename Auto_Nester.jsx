//@target photoshop

function getAllArtLayers(parent, list) {
    for (var i = 0; i < parent.layers.length; i++) {
        var current = parent.layers[i];
        if (!current.visible || current.isBackgroundLayer) continue;

        if (current.typename === "ArtLayer") {
            if (!current.allLocked && !current.positionLocked) {
                list.push(current);
            }
        } else if (current.typename === "LayerSet") {
            getAllArtLayers(current, list);
        }
    }
}

// MaxRects 2D Bin Packer (evaluates 0° and 90° rotation prioritizing lowest bottom edge)
function MaxRectsPacker(binWidth, binHeight) {
    this.freeRects = [{ x: 0, y: 0, w: binWidth, h: binHeight }];
}

MaxRectsPacker.prototype.insert = function(w, h) {
    var bestNode = { x: 0, y: 0, w: 0, h: 0, rotated: false };
    var bestBottomY = Infinity;
    var bestY = Infinity;
    var bestShortSideFit = Infinity;
    var found = false;

    for (var i = 0; i < this.freeRects.length; i++) {
        var rect = this.freeRects[i];

        // 1. Evaluate 0° (upright)
        if (w <= rect.w && h <= rect.h) {
            var bottomY = rect.y + h;
            var leftoverHoriz = Math.abs(rect.w - w);
            if (
                bottomY < bestBottomY ||
                (bottomY === bestBottomY && rect.y < bestY) ||
                (bottomY === bestBottomY && rect.y === bestY && leftoverHoriz < bestShortSideFit)
            ) {
                bestNode = { x: rect.x, y: rect.y, w: w, h: h, rotated: false };
                bestBottomY = bottomY;
                bestY = rect.y;
                bestShortSideFit = leftoverHoriz;
                found = true;
            }
        }

        // 2. Evaluate 90° (rotated sideways)
        if (h <= rect.w && w <= rect.h) {
            var rotBottomY = rect.y + w; // 'w' becomes the new height when rotated
            var rotLeftoverHoriz = Math.abs(rect.w - h);
            if (
                rotBottomY < bestBottomY ||
                (rotBottomY === bestBottomY && rect.y < bestY) ||
                (rotBottomY === bestBottomY && rect.y === bestY && rotLeftoverHoriz < bestShortSideFit)
            ) {
                bestNode = { x: rect.x, y: rect.y, w: h, h: w, rotated: true };
                bestBottomY = rotBottomY;
                bestY = rect.y;
                bestShortSideFit = rotLeftoverHoriz;
                found = true;
            }
        }
    }

    if (!found) return null;

    // Split intersecting free rectangles around the newly placed piece
    var numRects = this.freeRects.length;
    for (var j = 0; j < numRects; j++) {
        if (this.splitFreeNode(this.freeRects[j], bestNode)) {
            this.freeRects.splice(j, 1);
            j--;
            numRects--;
        }
    }

    this.pruneFreeList();
    return bestNode;
};

MaxRectsPacker.prototype.splitFreeNode = function(freeNode, usedNode) {
    if (usedNode.x >= freeNode.x + freeNode.w || usedNode.x + usedNode.w <= freeNode.x ||
        usedNode.y >= freeNode.y + freeNode.h || usedNode.y + usedNode.h <= freeNode.y) {
        return false;
    }

    if (usedNode.x < freeNode.x + freeNode.w && usedNode.x + usedNode.w > freeNode.x) {
        if (usedNode.y > freeNode.y && usedNode.y < freeNode.y + freeNode.h) {
            this.freeRects.push({ x: freeNode.x, y: freeNode.y, w: freeNode.w, h: usedNode.y - freeNode.y });
        }
        if (usedNode.y + usedNode.h < freeNode.y + freeNode.h) {
            this.freeRects.push({ x: freeNode.x, y: usedNode.y + usedNode.h, w: freeNode.w, h: freeNode.y + freeNode.h - (usedNode.y + usedNode.h) });
        }
    }

    if (usedNode.y < freeNode.y + freeNode.h && usedNode.y + usedNode.h > freeNode.y) {
        if (usedNode.x > freeNode.x && usedNode.x < freeNode.x + freeNode.w) {
            this.freeRects.push({ x: freeNode.x, y: freeNode.y, w: usedNode.x - freeNode.x, h: freeNode.h });
        }
        if (usedNode.x + usedNode.w < freeNode.x + freeNode.w) {
            this.freeRects.push({ x: usedNode.x + usedNode.w, y: freeNode.y, w: freeNode.x + freeNode.w - (usedNode.x + usedNode.w), h: freeNode.h });
        }
    }
    return true;
};

MaxRectsPacker.prototype.pruneFreeList = function() {
    for (var i = 0; i < this.freeRects.length; i++) {
        for (var j = i + 1; j < this.freeRects.length; j++) {
            var a = this.freeRects[i];
            var b = this.freeRects[j];
            if (a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h) {
                this.freeRects.splice(i, 1);
                i--;
                break;
            }
            if (b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h) {
                this.freeRects.splice(j, 1);
                j--;
            }
        }
    }
};

function autoPackMaxRects() {
    if (app.documents.length === 0) {
        alert("Please open a document with your print layers first.");
        return;
    }

    var doc = app.activeDocument;
    var originalRulerUnits = app.preferences.rulerUnits;
    app.preferences.rulerUnits = Units.INCHES;

    // 1. User Inputs
    var rollWidthInput = prompt("Enter printable roll width (in inches):", "35.5");
    if (rollWidthInput === null) return;
    var rollWidth = parseFloat(rollWidthInput);

    var gapInput = prompt("Enter spacing gap between pieces (in inches):", "0.2");
    if (gapInput === null) return;
    var gap = parseFloat(gapInput);

    // 2. Collect all individual unlocked visible ArtLayers
    var rawLayers = [];
    getAllArtLayers(doc, rawLayers);

    var items = [];
    for (var i = 0; i < rawLayers.length; i++) {
        var layer = rawLayers[i];
        var b = layer.bounds;
        var w = b[2].as("in") - b[0].as("in");
        var h = b[3].as("in") - b[1].as("in");

        if (w > 0 && h > 0) {
            var minDim = Math.min(w, h);
            if (minDim + gap > rollWidth) {
                alert("Layer '" + layer.name + "' (" + w.toFixed(2) + "\" x " + h.toFixed(2) + "\") is wider than the roll width even when rotated.");
                app.preferences.rulerUnits = originalRulerUnits;
                return;
            }

            items.push({
                layer: layer,
                width: w,
                height: h,
                area: w * h
            });
        }
    }

    if (items.length === 0) {
        alert("No unlocked, visible layers found to arrange.");
        app.preferences.rulerUnits = originalRulerUnits;
        return;
    }

    // 3. Sort largest area first
    items.sort(function(a, b) {
        return b.area - a.area;
    });

    // 4. Expand temporary canvas height
    var maxTempHeight = 300;
    doc.resizeCanvas(UnitValue(rollWidth, "in"), UnitValue(maxTempHeight, "in"), AnchorPosition.TOPLEFT);

    // 5. Pack every layer using MaxRects
    var usableW = rollWidth - gap;
    var usableH = maxTempHeight - gap;
    var packer = new MaxRectsPacker(usableW, usableH);
    var maxUsedY = 0;

    for (var j = 0; j < items.length; j++) {
        var item = items[j];
        var placement = packer.insert(item.width + gap, item.height + gap);

        if (!placement) {
            alert("Could not fit all layers within 300 inches of roll height.");
            break;
        }

        if (placement.rotated) {
            item.layer.rotate(90, AnchorPosition.MIDDLECENTER);
        }

        var targetX = placement.x + gap;
        var targetY = placement.y + gap;
        var currentBounds = item.layer.bounds;
        var deltaX = targetX - currentBounds[0].as("in");
        var deltaY = targetY - currentBounds[1].as("in");

        item.layer.translate(UnitValue(deltaX, "in"), UnitValue(deltaY, "in"));

        var bottomEdge = targetY + (placement.rotated ? item.width : item.height);
        if (bottomEdge > maxUsedY) {
            maxUsedY = bottomEdge;
        }
    }

    // 6. Crop canvas height cleanly to the bottom of the lowest piece + gap
    var finalHeight = maxUsedY + gap;
    doc.resizeCanvas(UnitValue(rollWidth, "in"), UnitValue(finalHeight, "in"), AnchorPosition.TOPLEFT);

    app.preferences.rulerUnits = originalRulerUnits;
    alert(
        "Done! Tightly packed " + items.length + " layers onto a " +
        rollWidth + "\" x " + finalHeight.toFixed(2) + "\" canvas."
    );
}

app.activeDocument.suspendHistory("MaxRects Auto Pack All Layers", "autoPackMaxRects()");
