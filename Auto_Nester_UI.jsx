//@target photoshop

app.bringToFront();

// ============================================================
// AUTONEST - RECTANGULAR MAXRECTS PACKER + BATCH IMPORT
// Compatible target: Photoshop CS6 / Photoshop 2020+
// Input formats: PSD, PSB, TIF, TIFF
// Layers inside groups are packed individually.
// Groups are retained for organization only.
// ============================================================

function getAllArtLayers(parent, list, parentLocked) {
    var inheritedLock = parentLocked === true;

    for (var i = 0; i < parent.layers.length; i++) {
        var current = parent.layers[i];

        if (!current.visible || current.isBackgroundLayer) continue;

        if (current.typename === "LayerSet") {
            var groupLocked = inheritedLock || current.allLocked || current.positionLocked;
            if (!groupLocked) {
                getAllArtLayers(current, list, groupLocked);
            }
        } else if (current.typename === "ArtLayer") {
            if (!inheritedLock && !current.allLocked && !current.positionLocked) {
                list.push(current);
            }
        }
    }
}

// ============================================================
// MAXRECTS 2D BIN PACKER
// ============================================================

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
    if (
        usedNode.x >= freeNode.x + freeNode.w ||
        usedNode.x + usedNode.w <= freeNode.x ||
        usedNode.y >= freeNode.y + freeNode.h ||
        usedNode.y + usedNode.h <= freeNode.y
    ) return false;

    if (usedNode.x < freeNode.x + freeNode.w && usedNode.x + usedNode.w > freeNode.x) {
        if (usedNode.y > freeNode.y && usedNode.y < freeNode.y + freeNode.h) {
            this.freeRects.push({
                x: freeNode.x, y: freeNode.y, w: freeNode.w, h: usedNode.y - freeNode.y
            });
        }
        if (usedNode.y + usedNode.h < freeNode.y + freeNode.h) {
            this.freeRects.push({
                x: freeNode.x,
                y: usedNode.y + usedNode.h,
                w: freeNode.w,
                h: freeNode.y + freeNode.h - (usedNode.y + usedNode.h)
            });
        }
    }

    if (usedNode.y < freeNode.y + freeNode.h && usedNode.y + usedNode.h > freeNode.y) {
        if (usedNode.x > freeNode.x && usedNode.x < freeNode.x + freeNode.w) {
            this.freeRects.push({
                x: freeNode.x, y: freeNode.y, w: usedNode.x - freeNode.x, h: freeNode.h
            });
        }
        if (usedNode.x + usedNode.w < freeNode.x + freeNode.w) {
            this.freeRects.push({
                x: usedNode.x + usedNode.w,
                y: freeNode.y,
                w: freeNode.x + freeNode.w - (usedNode.x + usedNode.w),
                h: freeNode.h
            });
        }
    }
    return true;
};

MaxRectsPacker.prototype.pruneFreeList = function() {
    for (var i = 0; i < this.freeRects.length; i++) {
        for (var j = i + 1; j < this.freeRects.length; j++) {
            var a = this.freeRects[i];
            var b = this.freeRects[j];

            if (
                a.x >= b.x && a.y >= b.y &&
                a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
            ) {
                this.freeRects.splice(i, 1);
                i--;
                break;
            }

            if (
                b.x >= a.x && b.y >= a.y &&
                b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h
            ) {
                this.freeRects.splice(j, 1);
                j--;
            }
        }
    }
};

// ============================================================
// UI HELPERS
// ============================================================

function showPackerDialog() {
    var win = new Window("dialog", "AutoNest - Sublimation Auto-Packer");
    win.orientation = "column";
    win.alignChildren = ["fill", "top"];
    win.spacing = 10;
    win.margins = 16;

    var savedWidth = "35";
    var savedGap = "0.5";
    var savedUnitIndex = 0;
    var savedRotate = true;
    var savedMode = 0;
    var savedOutputFormat = 0;

    try {
        var desc = app.getCustomOptions("AutoNestBatchSettingsV1");
        if (desc.hasKey(stringIDToTypeID("rollWidth"))) savedWidth = desc.getString(stringIDToTypeID("rollWidth"));
        if (desc.hasKey(stringIDToTypeID("gap"))) savedGap = desc.getString(stringIDToTypeID("gap"));
        if (desc.hasKey(stringIDToTypeID("unitIndex"))) savedUnitIndex = desc.getInteger(stringIDToTypeID("unitIndex"));
        if (desc.hasKey(stringIDToTypeID("allowRotate"))) savedRotate = desc.getBoolean(stringIDToTypeID("allowRotate"));
        if (desc.hasKey(stringIDToTypeID("mode"))) savedMode = desc.getInteger(stringIDToTypeID("mode"));
        if (desc.hasKey(stringIDToTypeID("outputFormat"))) savedOutputFormat = desc.getInteger(stringIDToTypeID("outputFormat"));
    } catch (e) {}

    var pnlMode = win.add("panel", undefined, "1. Processing Mode");
    pnlMode.orientation = "column";
    pnlMode.alignChildren = ["fill", "top"];
    pnlMode.margins = 12;

    var modeRow = pnlMode.add("group");
    modeRow.add("statictext", undefined, "Process:").preferredSize.width = 145;
    var ddMode = modeRow.add("dropdownlist", undefined, [
        "Current Open Document",
        "Batch Folder - Combine Files"
    ]);
    ddMode.selection = Math.max(0, Math.min(savedMode, 1));
    ddMode.preferredSize.width = 230;

    var folderRow = pnlMode.add("group");
    folderRow.add("statictext", undefined, "Source Folder:").preferredSize.width = 145;
    var txtFolder = folderRow.add("edittext", undefined, "");
    txtFolder.preferredSize.width = 250;
    var btnBrowse = folderRow.add("button", undefined, "Browse...");

    var outputRow = pnlMode.add("group");
    outputRow.add("statictext", undefined, "Output Format:").preferredSize.width = 145;
    var ddOutput = outputRow.add("dropdownlist", undefined, ["Photoshop Document (.psd)", "Large Document (.psb)"]);
    ddOutput.selection = Math.max(0, Math.min(savedOutputFormat, 1));
    ddOutput.preferredSize.width = 230;

    function updateModeUI() {
        var batch = ddMode.selection.index === 1;
        folderRow.visible = batch;
        outputRow.visible = batch;
        win.layout.layout(true);
    }
    ddMode.onChange = updateModeUI;
    btnBrowse.onClick = function() {
        var selected = Folder.selectDialog("Select folder containing PSD, PSB or layered TIFF files");
        if (selected) txtFolder.text = selected.fsName;
    };

    var pnlDimensions = win.add("panel", undefined, "2. Roll & Spacing Setup");
    pnlDimensions.orientation = "column";
    pnlDimensions.alignChildren = ["fill", "top"];
    pnlDimensions.margins = 12;
    pnlDimensions.spacing = 8;

    var grpUnit = pnlDimensions.add("group");
    grpUnit.add("statictext", undefined, "Measurement Unit:").preferredSize.width = 145;
    var ddUnit = grpUnit.add("dropdownlist", undefined, ["Inches (in)", "Centimeters (cm)", "Millimeters (mm)"]);
    ddUnit.selection = Math.max(0, Math.min(savedUnitIndex, 2));
    ddUnit.preferredSize.width = 140;

    var grpWidth = pnlDimensions.add("group");
    grpWidth.add("statictext", undefined, "Printable Roll Width:").preferredSize.width = 145;
    var txtWidth = grpWidth.add("edittext", undefined, savedWidth);
    txtWidth.preferredSize.width = 90;
    var lblWidthUnit = grpWidth.add("statictext", undefined, "in");
    lblWidthUnit.preferredSize.width = 30;

    var grpGap = pnlDimensions.add("group");
    grpGap.add("statictext", undefined, "Spacing Between Layers:").preferredSize.width = 145;
    var txtGap = grpGap.add("edittext", undefined, savedGap);
    txtGap.preferredSize.width = 90;
    var lblGapUnit = grpGap.add("statictext", undefined, "in");
    lblGapUnit.preferredSize.width = 30;

    function updateUnitLabels() {
        var shortUnit = "in";
        if (ddUnit.selection.index === 1) shortUnit = "cm";
        if (ddUnit.selection.index === 2) shortUnit = "mm";
        lblWidthUnit.text = shortUnit;
        lblGapUnit.text = shortUnit;
    }
    ddUnit.onChange = updateUnitLabels;
    updateUnitLabels();

    var pnlOptions = win.add("panel", undefined, "3. Nesting Behavior");
    pnlOptions.orientation = "column";
    pnlOptions.alignChildren = ["left", "top"];
    pnlOptions.margins = 12;
    var chkRotate = pnlOptions.add("checkbox", undefined, "Auto-rotate layers 90 degrees when beneficial");
    chkRotate.value = savedRotate;

    var note = win.add("statictext", undefined,
        "Batch mode preserves source groups, but packs eligible individual layers separately.",
        { multiline: true }
    );
    note.maximumSize.height = 34;

    var grpButtons = win.add("group");
    grpButtons.alignment = "right";
    grpButtons.add("button", undefined, "Cancel", { name: "cancel" });
    var btnRun = grpButtons.add("button", undefined, "Run", { name: "ok" });

    btnRun.onClick = function() {
        var width = parseFloat(txtWidth.text);
        var gap = parseFloat(txtGap.text);
        if (isNaN(width) || !isFinite(width) || width <= 0) {
            alert("Please enter a valid positive roll width.");
            txtWidth.active = true;
            return;
        }
        if (isNaN(gap) || !isFinite(gap) || gap < 0) {
            alert("Please enter a valid spacing value (zero or greater).");
            txtGap.active = true;
            return;
        }
        if (gap >= width) {
            alert("Spacing must be smaller than the roll width.");
            txtGap.active = true;
            return;
        }
        if (ddMode.selection.index === 1 && txtFolder.text === "") {
            alert("Please select a source folder.");
            btnBrowse.active = true;
            return;
        }
        win.close(1);
    };

    // Apply visibility only after every control has been added. Calling
    // layout.layout(true) earlier (right after the Process dropdown) causes
    // ScriptUI to calculate the dialog before the settings and buttons exist.
    updateModeUI();
    win.layout.layout(true);
    win.layout.resize();
    win.center();

    if (win.show() !== 1) return null;

    var result = {
        mode: ddMode.selection.index,
        folderPath: txtFolder.text,
        outputFormat: ddOutput.selection.index,
        rollWidth: parseFloat(txtWidth.text),
        gap: parseFloat(txtGap.text),
        unitIndex: ddUnit.selection.index,
        allowRotate: chkRotate.value
    };

    try {
        var saveDesc = new ActionDescriptor();
        saveDesc.putString(stringIDToTypeID("rollWidth"), txtWidth.text);
        saveDesc.putString(stringIDToTypeID("gap"), txtGap.text);
        saveDesc.putInteger(stringIDToTypeID("unitIndex"), ddUnit.selection.index);
        saveDesc.putBoolean(stringIDToTypeID("allowRotate"), chkRotate.value);
        saveDesc.putInteger(stringIDToTypeID("mode"), ddMode.selection.index);
        saveDesc.putInteger(stringIDToTypeID("outputFormat"), ddOutput.selection.index);
        app.putCustomOptions("AutoNestBatchSettingsV1", saveDesc, true);
    } catch (saveError) {}

    return result;
}

function createProgressWindow(title) {
    var win = new Window("palette", title);
    win.orientation = "column";
    win.alignChildren = ["fill", "top"];
    win.spacing = 8;
    win.margins = 14;

    var status = win.add("statictext", undefined, "Preparing...");
    status.preferredSize.width = 390;
    var bar = win.add("progressbar", undefined, 0, 100);
    bar.preferredSize = [390, 18];
    var detail = win.add("statictext", undefined, "Please wait.");
    detail.preferredSize.width = 390;

    win.show();

    return {
        update: function(value, message, detailMessage) {
            bar.value = Math.max(0, Math.min(100, value));
            status.text = message;
            detail.text = detailMessage || "Please wait...";
            // Refresh only this ScriptUI progress palette. app.refresh()
            // forces Photoshop to refresh the active document window too,
            // which is expensive during per-layer nesting operations.
            win.update();
        },
        close: function() {
            try { win.close(); } catch (e) {}
        }
    };
}

// ============================================================
// FILE / DOCUMENT HELPERS
// ============================================================

function getSupportedFiles(folder) {
    var files = folder.getFiles(function(f) {
        if (!(f instanceof File)) return false;
        return /\.(psd|psb|tif|tiff)$/i.test(f.name);
    });

    files.sort(function(a, b) {
        var an = a.name.toLowerCase();
        var bn = b.name.toLowerCase();
        if (an < bn) return -1;
        if (an > bn) return 1;
        return 0;
    });
    return files;
}

function getBaseName(fileName) {
    return fileName.replace(/\.[^\.]+$/, "");
}

function snapshotTopLevelLayers(doc) {
    var result = [];
    for (var i = 0; i < doc.layers.length; i++) {
        result.push(doc.layers[i]);
    }
    return result;
}

function makeSourceGroupInDocument(doc, sourceName) {
    var originalLayers = snapshotTopLevelLayers(doc);
    var group = doc.layerSets.add();
    group.name = sourceName;

    // Move original top-level layers into a source-named group.
    // Background layers cannot be moved into groups and remain excluded,
    // matching the original layer collector's behavior.
    for (var i = originalLayers.length - 1; i >= 0; i--) {
        var layer = originalLayers[i];
        try {
            var isBackground = (layer.typename === "ArtLayer" && layer.isBackgroundLayer);
            if (!isBackground) {
                layer.move(group, ElementPlacement.INSIDE);
            } else {
                // Background layers are excluded from packing, matching the
                // original collector. Hide the first document background so
                // it cannot cover the combined transparent layout.
                layer.visible = false;
            }
        } catch (moveError) {
            throw new Error("Could not organize layer '" + layer.name + "' in source group '" + sourceName + "': " + moveError.message);
        }
    }
    return group;
}

function importDocumentLayers(sourceDoc, outputDoc, sourceName, progress, progressValue) {
    var sourceLayers = snapshotTopLevelLayers(sourceDoc);
    app.activeDocument = outputDoc;
    var outputGroup = outputDoc.layerSets.add();
    outputGroup.name = sourceName;

    var importUpdateInterval = Math.max(1, Math.ceil(sourceLayers.length / 10));
    for (var i = sourceLayers.length - 1; i >= 0; i--) {
        var sourceLayer = sourceLayers[i];
        try {
            var isBackground = (sourceLayer.typename === "ArtLayer" && sourceLayer.isBackgroundLayer);
            if (!isBackground) {
                // Photoshop only allows duplicating from the frontmost document.
                // Keep the source document active for the duplicate operation;
                // outputGroup remains the destination container in outputDoc.
                app.activeDocument = sourceDoc;
                sourceLayer.duplicate(outputGroup, ElementPlacement.INSIDE);
            }
        } catch (duplicateError) {
            throw new Error(
                "Could not import layer '" + sourceLayer.name +
                "' from '" + sourceName + "': " + duplicateError.message
            );
        }
        if (progress) {
            var importedCount = sourceLayers.length - i;
            if (importedCount % importUpdateInterval === 0 || importedCount === sourceLayers.length) {
                var subPercent = progressValue + Math.round((importedCount / Math.max(1, sourceLayers.length)) * 2);
                progress.update(subPercent, "Importing source layers...", sourceName + ": " + sourceLayer.name);
            }
        }
    }

    // Return focus to the combined document after all layers have been transferred.
    app.activeDocument = outputDoc;
}

function validateDocumentCompatibility(sourceDoc, referenceDoc, sourceName) {
    var resolutionDifference = Math.abs(sourceDoc.resolution - referenceDoc.resolution);
    if (resolutionDifference > 0.01) {
        throw new Error(
            "Resolution mismatch in '" + sourceName + "'.\n\n" +
            "Expected: " + referenceDoc.resolution.toFixed(3) + " PPI\n" +
            "Found: " + sourceDoc.resolution.toFixed(3) + " PPI\n\n" +
            "All source files must have the same resolution. No packing was performed."
        );
    }

    if (sourceDoc.mode !== referenceDoc.mode) {
        throw new Error(
            "Color mode mismatch in '" + sourceName + "'.\n\n" +
            "All source files must use the same color mode for reliable layer transfer."
        );
    }

    if (sourceDoc.bitsPerChannel !== referenceDoc.bitsPerChannel) {
        throw new Error(
            "Bit depth mismatch in '" + sourceName + "'.\n\n" +
            "All source files must use the same bit depth for reliable layer transfer."
        );
    }
}

function prepareBatchDocument(folder, files, outputFile, progress) {
    var outputDoc = null;
    var currentSourceDoc = null;

    try {
        progress.update(2, "Opening first source file...", files[0].name);
        currentSourceDoc = app.open(files[0]);
        outputDoc = currentSourceDoc;

        var referenceResolution = outputDoc.resolution;
        var referenceMode = outputDoc.mode;
        var referenceBits = outputDoc.bitsPerChannel;

        progress.update(5, "Organizing first source file...", files[0].name);
        makeSourceGroupInDocument(outputDoc, getBaseName(files[0].name));

        for (var i = 1; i < files.length; i++) {
            var percent = 5 + Math.round((i / files.length) * 38);
            progress.update(percent, "Opening and checking source files...", (i + 1) + " of " + files.length + ": " + files[i].name);

            currentSourceDoc = app.open(files[i]);
            validateDocumentCompatibility(currentSourceDoc, outputDoc, files[i].name);

            progress.update(percent + 1, "Importing layers...", files[i].name);
            importDocumentLayers(
                currentSourceDoc,
                outputDoc,
                getBaseName(files[i].name),
                progress,
                percent + 1
            );

            currentSourceDoc.close(SaveOptions.DONOTSAVECHANGES);
            currentSourceDoc = null;
            app.activeDocument = outputDoc;
        }

        app.activeDocument = outputDoc;
        progress.update(45, "All source files imported.", files.length + " files combined. Preparing layers for nesting.");
        return outputDoc;

    } catch (e) {
        try {
            if (currentSourceDoc && currentSourceDoc !== outputDoc) {
                currentSourceDoc.close(SaveOptions.DONOTSAVECHANGES);
            }
        } catch (closeSourceError) {}

        try {
            if (outputDoc) outputDoc.close(SaveOptions.DONOTSAVECHANGES);
        } catch (closeOutputError) {}

        throw e;
    }
}

// ============================================================
// HISTORY WRAPPER
// Photoshop's suspendHistory evaluates its second argument as script text.
// Keep the arguments/results in a global context so both current-document
// and batch packing can be grouped into one undo state.
// ============================================================

var autoNestPackingHistoryContext = null;

function autoNestPackingHistoryEntry() {
    var context = autoNestPackingHistoryContext;
    if (!context) throw new Error("AutoNest history context is unavailable.");

    try {
        context.result = executePacking(
            context.doc,
            context.settings,
            context.progress,
            context.progressStart,
            context.progressEnd
        );
    } catch (packingError) {
        context.error = packingError;
    }
}

function executePackingWithHistory(doc, settings, progress, progressStart, progressEnd) {
    var context = {
        doc: doc,
        settings: settings,
        progress: progress,
        progressStart: progressStart,
        progressEnd: progressEnd,
        result: null,
        error: null
    };

    autoNestPackingHistoryContext = context;
    try {
        // suspendHistory must run against the document being modified.
        app.activeDocument = doc;
        doc.suspendHistory("AutoNest - Nest Layers", "autoNestPackingHistoryEntry()");
    } finally {
        autoNestPackingHistoryContext = null;
    }

    if (context.error) throw context.error;
    if (context.result === null) {
        throw new Error("Photoshop did not complete the AutoNest packing operation.");
    }
    return context.result;
}

// ============================================================
// PACKING ENGINE
// ============================================================

function executePacking(doc, settings, progress, progressStart, progressEnd) {
    var originalRulerUnits = app.preferences.rulerUnits;
    var psUnit = Units.INCHES;
    var unitLabel = "\"";
    var unitStr = "in";
    var maxTempHeight = 300;

    if (settings.unitIndex === 1) {
        psUnit = Units.CM;
        unitLabel = " cm";
        unitStr = "cm";
        maxTempHeight = 762;
    } else if (settings.unitIndex === 2) {
        psUnit = Units.MM;
        unitLabel = " mm";
        unitStr = "mm";
        maxTempHeight = 7620;
    }

    var rollWidth = settings.rollWidth;
    var gap = settings.gap;
    var items = [];
    var placements = [];
    var maxUsedY = 0;
    var lastProgressValue = -999;

    function reportPackingProgress(value, message, detail, force) {
        if (!progress) return;
        // Refresh the ScriptUI palette at most about once per 2 percentage
        // points instead of forcing a UI redraw for every individual layer.
        if (force || value >= progressEnd || value - lastProgressValue >= 2) {
            progress.update(value, message, detail);
            lastProgressValue = value;
        }
    }

    try {
        app.preferences.rulerUnits = psUnit;

        reportPackingProgress(progressStart, "Scanning eligible layers...", "Collecting visible, unlocked ArtLayers from all groups.", true);
        var rawLayers = [];
        getAllArtLayers(doc, rawLayers, false);

        for (var i = 0; i < rawLayers.length; i++) {
            var layer = rawLayers[i];
            var b = layer.bounds;
            var w = b[2].as(unitStr) - b[0].as(unitStr);
            var h = b[3].as(unitStr) - b[1].as(unitStr);

            if (w > 0 && h > 0) {
                var checkDim = settings.allowRotate ? Math.min(w, h) : w;
                if (checkDim + gap > rollWidth) {
                    throw new Error(
                        "Layer '" + layer.name + "' (" + w.toFixed(2) + unitLabel +
                        " x " + h.toFixed(2) + unitLabel + ") is wider than the roll width."
                    );
                }
                items.push({ layer: layer, width: w, height: h, area: w * h });
            }
        }

        if (items.length === 0) {
            throw new Error("No unlocked, visible, non-background ArtLayers were found to arrange.");
        }

        items.sort(function(a, b) { return b.area - a.area; });

        // Preflight all placements before modifying the document.
        reportPackingProgress(progressStart + 2, "Calculating layout...", items.length + " individual layers found.", true);
        var usableW = rollWidth - gap;
        var usableH = maxTempHeight - gap;
        var packer = new MaxRectsPacker(usableW, usableH, settings.allowRotate);

        for (var j = 0; j < items.length; j++) {
            var item = items[j];
            var placement = packer.insert(item.width + gap, item.height + gap);

            if (!placement) {
                throw new Error(
                    "Could not fit all layers within the maximum temporary height of " +
                    maxTempHeight + unitLabel + ".\n\nNo layers were moved."
                );
            }

            placements.push(placement);
            var bottomEdge = placement.y + gap + (placement.rotated ? item.width : item.height);
            if (bottomEdge > maxUsedY) maxUsedY = bottomEdge;

            var calcPercent = progressStart + 3 + Math.round(((j + 1) / items.length) * 22);
            reportPackingProgress(calcPercent, "Calculating layout...", "Layer " + (j + 1) + " of " + items.length, j === items.length - 1);
        }

        var finalHeight = maxUsedY + gap;
        if (finalHeight <= 0 || finalHeight > maxTempHeight) {
            throw new Error("Calculated canvas height is invalid. No layers were moved.");
        }

        // Only after successful preflight do we resize and move layers.
        reportPackingProgress(progressStart + 27, "Preparing document canvas...", "Expanding canvas before positioning layers.", true);
        doc.resizeCanvas(
            UnitValue(rollWidth, unitStr),
            UnitValue(maxTempHeight, unitStr),
            AnchorPosition.TOPLEFT
        );

        for (var k = 0; k < items.length; k++) {
            var currentItem = items[k];
            var currentPlacement = placements[k];

            reportPackingProgress(
                progressStart + 28 + Math.round(((k + 1) / items.length) * 17),
                "Positioning layers...",
                "Layer " + (k + 1) + " of " + items.length + ": " + currentItem.layer.name,
                k === items.length - 1
            );

            if (currentPlacement.rotated) {
                currentItem.layer.rotate(90, AnchorPosition.MIDDLECENTER);
            }

            var targetX = currentPlacement.x + gap;
            var targetY = currentPlacement.y + gap;
            var currentBounds = currentItem.layer.bounds;
            var deltaX = targetX - currentBounds[0].as(unitStr);
            var deltaY = targetY - currentBounds[1].as(unitStr);

            currentItem.layer.translate(
                UnitValue(deltaX, unitStr),
                UnitValue(deltaY, unitStr)
            );
        }

        reportPackingProgress(progressEnd - 2, "Cropping document canvas...", "Setting final roll dimensions.", true);
        doc.resizeCanvas(
            UnitValue(rollWidth, unitStr),
            UnitValue(finalHeight, unitStr),
            AnchorPosition.TOPLEFT
        );

        reportPackingProgress(progressEnd, "Nesting completed.", items.length + " layers packed.", true);

        return {
            count: items.length,
            rollWidth: rollWidth,
            finalHeight: finalHeight,
            unitLabel: unitLabel
        };

    } finally {
        app.preferences.rulerUnits = originalRulerUnits;
    }
}

// ============================================================
// SAVE OUTPUT
// ============================================================

function saveBatchOutput(doc, outputFile, outputFormat, progress) {
    progress.update(97, "Saving combined document...", outputFile.fsName);

    if (outputFormat === 1) {
        // ExtendScript does not expose LargeDocumentFormatSaveOptions as a
        // constructible DOM class in all Photoshop versions. Save PSB through
        // Photoshop's Action Manager instead.
        var s2t = function (value) {
            return app.stringIDToTypeID(value);
        };
        var psbDescriptor = new ActionDescriptor();
        var psbFormatOptions = new ActionDescriptor();

        psbFormatOptions.putBoolean(s2t("maximizeCompatibility"), true);
        psbDescriptor.putObject(s2t("as"), s2t("largeDocumentFormat"), psbFormatOptions);
        psbDescriptor.putPath(s2t("in"), outputFile);
        psbDescriptor.putBoolean(s2t("copy"), false);
        psbDescriptor.putBoolean(s2t("lowerCase"), true);

        app.activeDocument = doc;
        executeAction(s2t("save"), psbDescriptor, DialogModes.NO);
    } else {
        var psdOptions = new PhotoshopSaveOptions();
        psdOptions.layers = true;
        doc.saveAs(outputFile, psdOptions, false, Extension.LOWERCASE);
    }

    progress.update(100, "Finished!", "Combined document saved successfully.");
}

// ============================================================
// MAIN
// ============================================================

function main() {
    var settings = showPackerDialog();
    if (settings === null) return;

    if (settings.mode === 0) {
        if (app.documents.length === 0) {
            alert("Please open a Photoshop document or choose Batch Folder mode.");
            return;
        }

        var currentDoc = app.activeDocument;
        var currentProgress = createProgressWindow("AutoNest - Packing Document");
        try {
            var currentResult = executePackingWithHistory(currentDoc, settings, currentProgress, 0, 100);
            app.activeDocument = currentDoc;
            alert(
                "Done! Packed " + currentResult.count + " individual layers onto a " +
                currentResult.rollWidth + currentResult.unitLabel + " x " +
                currentResult.finalHeight.toFixed(2) + currentResult.unitLabel + " canvas."
            );
        } catch (currentError) {
            alert("AutoNest Error:\n\n" + currentError.message);
        } finally {
            currentProgress.close();
        }
        return;
    }

    var folder = new Folder(settings.folderPath);
    if (!folder.exists) {
        alert("The selected source folder does not exist.");
        return;
    }

    var files = getSupportedFiles(folder);
    if (files.length === 0) {
        alert("No supported files were found.\n\nSupported formats: PSD, PSB, TIF and TIFF.");
        return;
    }

    var outputFile = File.saveDialog("Save combined AutoNest document", settings.outputFormat === 1 ? "Large Document:*.psb" : "Photoshop Document:*.psd");
    if (!outputFile) return;

    // Ensure the chosen output extension matches the selected format.
    var expectedExtension = settings.outputFormat === 1 ? ".psb" : ".psd";
    if (!new RegExp("\\" + expectedExtension + "$", "i").test(outputFile.name)) {
        outputFile = new File(outputFile.parent.fsName + "/" + getBaseName(outputFile.name) + expectedExtension);
    }

    // Never allow the output path to overwrite one of the source files.
    for (var f = 0; f < files.length; f++) {
        if (files[f].fsName.toLowerCase() === outputFile.fsName.toLowerCase()) {
            alert("Choose an output filename that is different from every source file.\n\nSource files will not be overwritten.");
            return;
        }
    }

    var progress = createProgressWindow("AutoNest - Batch Processing");
    var outputDoc = null;
    var batchSucceeded = false;

    try {
        progress.update(1, "Starting batch process...", files.length + " source files found.");
        outputDoc = prepareBatchDocument(folder, files, outputFile, progress);

        var packResult = executePackingWithHistory(outputDoc, settings, progress, 46, 94);
        app.activeDocument = outputDoc;

        saveBatchOutput(outputDoc, outputFile, settings.outputFormat, progress);
        batchSucceeded = true;

        progress.close();
        alert(
            "Batch AutoNest completed successfully!\n\n" +
            "Source files: " + files.length + "\n" +
            "Individual layers packed: " + packResult.count + "\n" +
            "Final canvas: " + packResult.rollWidth + packResult.unitLabel + " x " +
            packResult.finalHeight.toFixed(2) + packResult.unitLabel + "\n\n" +
            "Saved to:\n" + outputFile.fsName
        );

    } catch (batchError) {
        progress.close();
        alert("Batch AutoNest Error:\n\n" + batchError.message);

        // Do not leave a partially assembled output document open after a failed batch.
        // Source files on disk are never overwritten by this script.
        if (outputDoc && !batchSucceeded) {
            try { outputDoc.close(SaveOptions.DONOTSAVECHANGES); } catch (closeError) {}
        }
    } finally {
        try { progress.close(); } catch (progressError) {}
    }
}

main();
