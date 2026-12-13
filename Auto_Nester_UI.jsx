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

// MaxRects 2D Bin Packer
function MaxRectsPacker(binWidth, binHeight, allowRotate) {
    this.freeRects = [{ x: 0, y: 0, w: binWidth, h: binHeight }];
    this.allowRotate = allowRotate;
}

MaxRectsPacker.prototype.insert = function(w, h) {
    var bestNode = { x: 0, y: 0, w: 0, h: 0, rotated: false };
    var bestBottomY = Infinity;
    var bestY = Infinity;
    var bestShortSideFit = Infinity;
    var found = false;

    for (var i = 0; i < this.freeRects.length; i++) {
        var rect = this.freeRects[i];

        // 1. Evaluate 0 deg (upright)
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

        // 2. Evaluate 90 deg (rotated sideways) if enabled
        if (this.allowRotate && h <= rect.w && w <= rect.h) {
            var rotBottomY = rect.y + w;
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

// Build ScriptUI Dialog Window (Image Processor Style)
function showPackerDialog() {
    var win = new Window("dialog", "Sublimation Auto-Packer (MaxRects)");
    win.orientation = "column";
    win.alignChildren = ["fill", "top"];
    win.spacing = 12;
    win.margins = 16;

    // Load previously saved settings if available
    var savedWidth = "35.5";
    var savedGap = "0.2";
    var savedUnitIndex = 0; // 0 = Inches, 1 = Centimeters, 2 = Millimeters
    var savedRotate = true;

    try {
        var desc = app.getCustomOptions("SubliMaxRectsPackerSettings");
        if (desc.hasKey(stringIDToTypeID("rollWidth"))) savedWidth = desc.getString(stringIDToTypeID("rollWidth"));
        if (desc.hasKey(stringIDToTypeID("gap"))) savedGap = desc.getString(stringIDToTypeID("gap"));
        if (desc.hasKey(stringIDToTypeID("unitIndex"))) savedUnitIndex = desc.getInteger(stringIDToTypeID("unitIndex"));
        if (desc.hasKey(stringIDToTypeID("allowRotate"))) savedRotate = desc.getBoolean(stringIDToTypeID("allowRotate"));
    } catch (e) {}

    // Section 1: Roll & Spacing Settings
    var pnlDimensions = win.add("panel", undefined, "1. Roll & Spacing Setup");
    pnlDimensions.orientation = "column";
    pnlDimensions.alignChildren = ["fill", "top"];
    pnlDimensions.margins = 15;
    pnlDimensions.spacing = 10;

    // Row: Units
    var grpUnit = pnlDimensions.add("group");
    grpUnit.add("statictext", undefined, "Measurement Unit:").preferredSize.width = 145;
    var ddUnit = grpUnit.add("dropdownlist", undefined, ["Inches (in)", "Centimeters (cm)", "Millimeters (mm)"]);
    ddUnit.selection = savedUnitIndex;
    ddUnit.preferredSize.width = 140;

    // Row: Printable Roll Width
    var grpWidth = pnlDimensions.add("group");
    grpWidth.add("statictext", undefined, "Printable Roll Width:").preferredSize.width = 145;
    var txtWidth = grpWidth.add("edittext", undefined, savedWidth);
    txtWidth.preferredSize.width = 90;
    var lblWidthUnit = grpWidth.add("statictext", undefined, "in");
    lblWidthUnit.preferredSize.width = 30;

    // Row: Cut Gap
    var grpGap = pnlDimensions.add("group");
    grpGap.add("statictext", undefined, "Spacing Between Layers:").preferredSize.width = 145;
    var txtGap = grpGap.add("edittext", undefined, savedGap);
    txtGap.preferredSize.width = 90;
    var lblGapUnit = grpGap.add("statictext", undefined, "in");
    lblGapUnit.preferredSize.width = 30;

    // Update unit labels dynamically when dropdown changes
    function updateUnitLabels() {
        var shortUnit = "in";
        if (ddUnit.selection.index === 1) shortUnit = "cm";
        if (ddUnit.selection.index === 2) shortUnit = "mm";
        lblWidthUnit.text = shortUnit;
        lblGapUnit.text = shortUnit;
    }
    updateUnitLabels();
    ddUnit.onChange = updateUnitLabels;

    // Section 2: Nesting Options
    var pnlOptions = win.add("panel", undefined, "2. Nesting Behavior");
    pnlOptions.orientation = "column";
    pnlOptions.alignChildren = ["left", "top"];
    pnlOptions.margins = 15;
    pnlOptions.spacing = 8;

    var chkRotate = pnlOptions.add("checkbox", undefined, "Auto-rotate layers 90 deg for tightest fit (lowest height)");
    chkRotate.value = savedRotate;

    // Action Buttons (Run / Cancel on the right)
    var grpButtons = win.add("group");
    grpButtons.alignment = "right";
    var btnCancel = grpButtons.add("button", undefined, "Cancel", { name: "cancel" });
    var btnRun = grpButtons.add("button", undefined, "Run", { name: "ok" });

    txtWidth.active = true;

    if (win.show() !== 1) return null;

    var parsedWidth = parseFloat(txtWidth.text);
    var parsedGap = parseFloat(txtGap.text);

    if (isNaN(parsedWidth) || parsedWidth <= 0 || isNaN(parsedGap) || parsedGap < 0) {
        alert("Please enter valid positive numbers for Roll Width and Spacing.");
        return null;
    }

    // Save preferences for next time
    try {
        var saveDesc = new ActionDescriptor();
        saveDesc.putString(stringIDToTypeID("rollWidth"), txtWidth.text);
        saveDesc.putString(stringIDToTypeID("gap"), txtGap.text);
        saveDesc.putInteger(stringIDToTypeID("unitIndex"), ddUnit.selection.index);
        saveDesc.putBoolean(stringIDToTypeID("allowRotate"), chkRotate.value);
        app.putCustomOptions("SubliMaxRectsPackerSettings", saveDesc, true);
    } catch (e) {}

    return {
        rollWidth: parsedWidth,
        gap: parsedGap,
        unitIndex: ddUnit.selection.index,
        allowRotate: chkRotate.value
    };
}

function executePacking(settings) {
    var doc = app.activeDocument;
    var originalRulerUnits = app.preferences.rulerUnits;

    var psUnit = Units.INCHES;
    var unitLabel = "\"";
    var maxTempHeight = 300; // 300 inches

    if (settings.unitIndex === 1) {
        psUnit = Units.CM;
        unitLabel = " cm";
        maxTempHeight = 762; // ~300 in in cm
    } else if (settings.unitIndex === 2) {
        psUnit = Units.MM;
        unitLabel = " mm";
        maxTempHeight = 7620; // ~300 in in mm
    }

    app.preferences.rulerUnits = psUnit;
    var unitStr = (settings.unitIndex === 0) ? "in" : (settings.unitIndex === 1 ? "cm" : "mm");

    var rollWidth = settings.rollWidth;
    var gap = settings.gap;

    // Collect individual unlocked visible ArtLayers
    var rawLayers = [];
    getAllArtLayers(doc, rawLayers);

    var items = [];
    for (var i = 0; i < rawLayers.length; i++) {
        var layer = rawLayers[i];
        var b = layer.bounds; // [left, top, right, bottom]
        var w = b[2].as(unitStr) - b[0].as(unitStr);
        var h = b[3].as(unitStr) - b[1].as(unitStr);

        if (w > 0 && h > 0) {
            var checkDim = settings.allowRotate ? Math.min(w, h) : w;
            if (checkDim + gap > rollWidth) {
                alert("Layer '" + layer.name + "' (" + w.toFixed(2) + unitLabel + " x " + h.toFixed(2) + unitLabel + ") is wider than the roll width.");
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

    // Sort largest area first
    items.sort(function(a, b) {
        return b.area - a.area;
    });

    // Expand canvas temporarily
    doc.resizeCanvas(UnitValue(rollWidth, unitStr), UnitValue(maxTempHeight, unitStr), AnchorPosition.TOPLEFT);

    // Run MaxRects packer
    var usableW = rollWidth - gap;
    var usableH = maxTempHeight - gap;
    var packer = new MaxRectsPacker(usableW, usableH, settings.allowRotate);
    var maxUsedY = 0;

    for (var j = 0; j < items.length; j++) {
        var item = items[j];
        var placement = packer.insert(item.width + gap, item.height + gap);

        if (!placement) {
            alert("Could not fit all layers within the maximum temporary roll height.");
            break;
        }

        if (placement.rotated) {
            item.layer.rotate(90, AnchorPosition.MIDDLECENTER);
        }

        var targetX = placement.x + gap;
        var targetY = placement.y + gap;
        var currentBounds = item.layer.bounds;
        var deltaX = targetX - currentBounds[0].as(unitStr);
        var deltaY = targetY - currentBounds[1].as(unitStr);

        item.layer.translate(UnitValue(deltaX, unitStr), UnitValue(deltaY, unitStr));

        var bottomEdge = targetY + (placement.rotated ? item.width : item.height);
        if (bottomEdge > maxUsedY) {
            maxUsedY = bottomEdge;
        }
    }

    // Trim canvas height to final layout bottom
    var finalHeight = maxUsedY + gap;
    doc.resizeCanvas(UnitValue(rollWidth, unitStr), UnitValue(finalHeight, unitStr), AnchorPosition.TOPLEFT);

    app.preferences.rulerUnits = originalRulerUnits;
    alert(
        "Done! Packed " + items.length + " layers onto a " +
        rollWidth + unitLabel + " x " + finalHeight.toFixed(2) + unitLabel + " canvas."
    );
}

var activePackSettings = null;

function main() {
    if (app.documents.length === 0) {
        alert("Please open a document with your print layers first.");
        return;
    }

    activePackSettings = showPackerDialog();
    if (activePackSettings === null) return;

    app.activeDocument.suspendHistory("Sublimation Auto-Packer (MaxRects)", "executePacking(activePackSettings)");
}

main();
