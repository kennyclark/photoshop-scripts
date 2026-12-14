
//@target photoshop

/*
    Adjustment Layer Baker
    Version 2.0

    Compatibility:
    Photoshop CS6 - Photoshop 2026+

    Features:
    - No ScriptUI
    - No prompts or alerts
    - No temporary documents
    - No progress windows
    - Compatible with Photoshop Actions
    - ADJUSTMENTS group takes priority
    - Automatic adjustment detection as fallback
    - Original adjustment source is deleted after processing

    Processing:
    1. Find ADJUSTMENTS group.
    2. If unavailable, detect top-level adjustment layers.
    3. Process eligible top-level layers.
    4. Copy adjustment layers into each target.
    5. Merge each target group.
    6. Delete original adjustment source.
*/

(function () {

    if (app.documents.length === 0) {
        return;
    }

    var doc = app.activeDocument;
    var previousDialogs = app.displayDialogs;

    var adjustmentGroup = null;
    var adjustmentLayers = [];
    var adjustmentSource = [];
    var targets = [];

    // --------------------------------------------------
    // ADJUSTMENT LAYER DETECTION
    // --------------------------------------------------

    function isAdjustmentLayer(layer) {

        var kindNames = [
            "BRIGHTNESSCONTRAST",
            "LEVELS",
            "CURVES",
            "EXPOSURE",
            "HUESATURATION",
            "COLORBALANCE",
            "PHOTOFILTER",
            "CHANNELMIXER",
            "SELECTIVECOLOR",
            "GRADIENTMAP",
            "INVERT",
            "POSTERIZE",
            "THRESHOLD",
            "VIBRANCE",
            "BLACKANDWHITE"
        ];

        try {

            var layerKind = layer.kind;

            for (var i = 0; i < kindNames.length; i++) {

                try {

                    var kind = LayerKind[kindNames[i]];

                    if (
                        kind !== undefined &&
                        layerKind == kind
                    ) {
                        return true;
                    }

                } catch (e) {}
            }

        } catch (e) {}

        return false;
    }

    // --------------------------------------------------
    // BACKGROUND DETECTION
    // --------------------------------------------------

    function isBackground(layer) {

        try {
            return layer.isBackgroundLayer;
        } catch (e) {
            return false;
        }
    }

    // --------------------------------------------------
    // FIND ADJUSTMENT SOURCE
    // --------------------------------------------------

    function findAdjustmentSource() {

        adjustmentGroup = null;
        adjustmentLayers = [];
        adjustmentSource = [];

        // First priority: ADJUSTMENTS group.

        for (var i = 0; i < doc.layers.length; i++) {

            var layer = doc.layers[i];

            if (
                layer.typename == "LayerSet" &&
                layer.name.toUpperCase() == "ADJUSTMENTS"
            ) {

                adjustmentGroup = layer;
                break;
            }
        }

        // If ADJUSTMENTS group exists,
        // use its direct contents.

        if (adjustmentGroup !== null) {

            for (
                var j = 0;
                j < adjustmentGroup.layers.length;
                j++
            ) {

                adjustmentSource.push(
                    adjustmentGroup.layers[j]
                );
            }

        } else {

            // Fallback: detect top-level adjustment layers.

            for (var k = 0; k < doc.layers.length; k++) {

                var candidate = doc.layers[k];

                if (isAdjustmentLayer(candidate)) {

                    adjustmentLayers.push(candidate);

                    adjustmentSource.push(candidate);
                }
            }
        }
    }

    // --------------------------------------------------
    // REMOVE HIDDEN TOP LEVEL LAYERS
    // --------------------------------------------------
    function removeHiddenTopLevelLayers() {

        // Iterate backwards because layers are being removed.
        for (var i = doc.layers.length - 1; i >= 0; i--) {

            var layer = doc.layers[i];

            // Preserve the adjustment source until processing ends.
            if (layer == adjustmentGroup) {
                continue;
            }

            // Remove hidden top-level layers only.
            if (!layer.visible) {

                // Never attempt to remove the Background layer.
                if (isBackground(layer)) {
                    continue;
                }

                layer.remove();
            }
        }
    }

    // --------------------------------------------------
    // COLLECT TARGET LAYERS
    // --------------------------------------------------

    function collectTargets() {

        targets = [];

        for (var i = 0; i < doc.layers.length; i++) {

            var layer = doc.layers[i];

            if (isBackground(layer)) {
                continue;
            }

            // Exclude the ADJUSTMENTS group.
            if (layer == adjustmentGroup) {
                continue;
            }

            // Exclude detected adjustment layers.
            if (
                adjustmentGroup === null &&
                isAdjustmentLayer(layer)
            ) {
                continue;
            }

            targets.push(layer);
        }
    }

    // --------------------------------------------------
    // DUPLICATE ADJUSTMENTS INTO TARGET
    // --------------------------------------------------

    function duplicateAdjustments(targetGroup) {

        /*
            Duplicate in reverse order.

            PLACEATBEGINNING inserts each new layer
            at the top of the target group.

            Reversing preserves the original stacking order.
        */

        for (
            var i = adjustmentSource.length - 1;
            i >= 0;
            i--
        ) {

            var sourceLayer = adjustmentSource[i];

            sourceLayer.duplicate(
                targetGroup,
                ElementPlacement.PLACEATBEGINNING
            );
        }
    }

    // --------------------------------------------------
    // PROCESS EXISTING GROUP
    // --------------------------------------------------

    function processGroup(group) {

        duplicateAdjustments(group);

        // Merge the group into one layer.
        group.merge();
    }

    // --------------------------------------------------
    // PROCESS REGULAR LAYER
    // --------------------------------------------------

    function processLayer(layer) {

        var originalName = layer.name;

        // Create wrapper group.
        var group = doc.layerSets.add();

        group.name = originalName;

        // Position group where the original layer was.
        group.move(
            layer,
            ElementPlacement.PLACEBEFORE
        );

        // Move original layer into the group.
        layer.move(
            group,
            ElementPlacement.PLACEATEND
        );

        // Copy adjustments into the group.
        duplicateAdjustments(group);

        // Merge everything into one resulting layer.
        group.merge();
    }

    // --------------------------------------------------
    // DELETE ORIGINAL ADJUSTMENT SOURCE
    // --------------------------------------------------

    function removeAdjustmentSource() {

        if (adjustmentGroup !== null) {

            adjustmentGroup.remove();

        } else {

            // Remove original adjustment layers.
            // Reverse order avoids index-related issues.

            for (
                var i = adjustmentLayers.length - 1;
                i >= 0;
                i--
            ) {

                adjustmentLayers[i].remove();
            }
        }
    }

    // --------------------------------------------------
    // MAIN
    // --------------------------------------------------

    try {

        app.displayDialogs = DialogModes.NO;

        // Step 1: Find adjustment source.
        findAdjustmentSource();

        if (adjustmentSource.length === 0) {
            return;
        }

        // Step 2: Remove hidden top-level layers.
        removeHiddenTopLevelLayers();

        // Step 3: Collect eligible targets.
        collectTargets();

        if (targets.length === 0) {
            return;
        }

        // Step 4: Process targets.
        for (var i = 0; i < targets.length; i++) {

            var target = targets[i];

            if (target.typename == "LayerSet") {
                processGroup(target);
            } else {
                processLayer(target);
            }
        }

        // Step 5: Remove original adjustment source.
        removeAdjustmentSource();

    } finally {

        app.displayDialogs = previousDialogs;

    }

})();
