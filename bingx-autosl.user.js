// ==UserScript==
// @name         BingX Auto Stop Loss Price Updater
// @namespace    http://tampermonkey.net/
// @version      0.2
// @description  Automatically updates the SL Trigger price based on the current price and a user-typed SL Ratio. Injects an "Auto SL Trigger" checkbox to allow users to toggle automatic updates on or off. When enabled, the script calculates the SL Trigger price using the formula: SL Trigger = Price * (1 ± Decimal Ratio), where Decimal Ratio is derived from the user input (e.g. "-50" becomes 0.005). The script monitors changes to the price and user input, applying updates in real-time while respecting user interactions with the input field.
// @match        https://*bingx.com/en/perpetual/*
// @grant        none
// @run-at       document-end
// @license      MIT
// ==/UserScript==

(function () {
  "use strict";

  function waitForSLRatioInput(options = {}) {
    const { timeout = 15000, interval = 200 } = options;
    return new Promise((resolve, reject) => {
      const check = () => {
        const spans = Array.from(document.querySelectorAll("span"));
        for (const sp of spans) {
          if (!sp.textContent) continue;
          if (sp.textContent.trim() === "SL Ratio") {
            const next = sp.nextElementSibling;
            if (!next) continue;
            if (next.tagName && next.tagName.toLowerCase() === "input") {
              return next;
            }
            const nested = next.querySelector && next.querySelector("input");
            if (nested) return nested;
          }
        }
        return null;
      };

      const found = check();
      if (found) return resolve(found);

      const observer = new MutationObserver(() => {
        const f = check();
        if (f) {
          observer.disconnect();
          clearTimeout(timer);
          clearInterval(poller);
          resolve(f);
        }
      });

      observer.observe(document.documentElement || document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });

      const poller = setInterval(() => {
        const f = check();
        if (f) {
          observer.disconnect();
          clearTimeout(timer);
          clearInterval(poller);
          resolve(f);
        }
      }, interval);

      const timer = setTimeout(() => {
        observer.disconnect();
        clearInterval(poller);
        reject(new Error("Timed out waiting for SL Ratio input"));
      }, timeout);
    });
  }

  // When found: monitor the input value and the price div each second
  waitForSLRatioInput({ timeout: 20000, interval: 150 })
    .then((inputSLRatio) => {
      const parseIntFromString = (s) => {
        if (!s) return NaN;
        const digits = s.replace(/\D/g, "");
        return digits ? parseInt(digits, 10) : NaN;
      };

      // locate SL Trigger input (next sibling of span 'SL Trigger')
      const slSpan = Array.from(document.querySelectorAll("span")).find(
        (s) => s.textContent && s.textContent.trim() === "SL Trigger",
      );
      const slTrigger = slSpan
        ? slSpan.nextElementSibling &&
          slSpan.nextElementSibling.tagName &&
          slSpan.nextElementSibling.tagName.toLowerCase() === "input"
          ? slSpan.nextElementSibling
          : slSpan.nextElementSibling && slSpan.nextElementSibling.querySelector
            ? slSpan.nextElementSibling.querySelector("input")
            : null
        : null;

      // Inject an "Auto SL Trigger" checkbox into the checkbox-group (if present)
      // Copy site's data-* attributes so site CSS selectors match our element.
      let autoCheckboxInput = null;
      try {
        const group = document.querySelector(".checkbox-group");
        if (group && !group.querySelector("[data-bx-autosl='auto-sl']")) {
          const html = `
            <div data-bx-autosl="auto-sl" data-v-c20315fe="" class="checkbox-item">
              <div data-v-f7b443e4="" data-v-c20315fe="" class="bx-checkbox-wrapper">
                <label data-v-2ca8e7a5="" data-v-f7b443e4="" class="bx-check-radio bx-check-radio-color__default">
                  <span data-v-2ca8e7a5="" class="bx-checkbox-btn-wrapper">
                    <input data-v-2ca8e7a5="" type="checkbox" class="bx-checkbox-input" value="">
                    <span data-v-2ca8e7a5="" class="bx-icon-check"><i data-v-8bfe5ea4="" data-v-2ca8e7a5="" class="bx-svg-warpper bx-icon-check-svg" style="height: 10px;"><i data-v-8bfe5ea4="" class="bx-svg-inner" style="width: 10px; height: 10px; --svg: url(\"https://static-app.bb-os.com/fe-common/svgAssets/ics-checkbox-selected.svg\");"></i></i></span>
                  </span>
                  <span data-v-2ca8e7a5="" class="bx-check-box-label"><span data-v-2ca8e7a5=""></span></span>
                </label>
              </div>
              <span data-v-3f7c61a8="" data-v-c20315fe=""><span data-v-3f7c61a8="" class="btn"><span data-v-c20315fe="" class="label text-underline">Auto SL Trigger</span></span></span>
            </div>`;
          group.insertAdjacentHTML("beforeend", html);

          // Add a minimal namespaced stylesheet so the injected node stays usable
          if (!document.getElementById("bingx-autosl-style")) {
            const css = `
              .checkbox-group [data-bx-autosl="auto-sl"] { display: inline-flex; align-items: center; margin-left: 8px; }
              .checkbox-group [data-bx-autosl="auto-sl"] .label.text-underline { cursor: pointer; }
              .checkbox-group [data-bx-autosl="auto-sl"] input.bx-checkbox-input { margin-right: 6px; }
            `;
            const style = document.createElement("style");
            style.id = "bingx-autosl-style";
            style.textContent = css;
            (document.head || document.documentElement).appendChild(style);
          }
        }
        const injected = document.querySelector(
          ".checkbox-group [data-bx-autosl='auto-sl']",
        );
        if (injected) {
          autoCheckboxInput = injected.querySelector("input.bx-checkbox-input");
          // Copy the site's checkbox icon inner markup (SVG wrapper) so the tick displays
          try {
            const siteIcon = document.querySelector(
              ".checkbox-group .checkbox-item .bx-icon-check",
            );
            const injectedIcon = injected.querySelector(".bx-icon-check");
            if (siteIcon && injectedIcon) {
              injectedIcon.innerHTML = siteIcon.innerHTML;
            }
          } catch (e) {
            if (DEBUG)
              console.warn("[bingx-autosl] failed to clone icon markup", e);
          }
        }
        // Keep the injected checkbox visually in sync with its label classes
        if (autoCheckboxInput) {
          const labelEl = autoCheckboxInput.closest("label");
          const syncVisual = () => {
            try {
              if (!labelEl) return;
              if (autoCheckboxInput.checked) {
                labelEl.classList.add("bx-check-radio__checked");
                autoCheckboxInput.setAttribute("checked", "");
              } else {
                labelEl.classList.remove("bx-check-radio__checked");
                autoCheckboxInput.removeAttribute("checked");
              }
            } catch (e) {
              if (DEBUG) console.warn("[bingx-autosl] syncVisual error", e);
            }
          };
          syncVisual();
          autoCheckboxInput.addEventListener("change", syncVisual);
        }
      } catch (e) {
        if (typeof console !== "undefined")
          console.warn("[bingx-autosl] failed to inject checkbox", e);
      }

      // --- User-event guard: only accept explicit user-typed ratios like "-50" ---
      let desiredRaw = null; // the accepted raw ratio (e.g. "-50")
      let userTyping = false;
      let typingTimeout = null;
      const DEBUG = false; // set to true to enable console debugging
      let slRatioFromSite = null; // latest SL Ratio value read back from the site

      inputSLRatio.addEventListener("keydown", () => {
        userTyping = true;
        clearTimeout(typingTimeout);
        typingTimeout = setTimeout(() => {
          userTyping = false;
        }, 1000);
      });

      inputSLRatio.addEventListener("input", (e) => {
        const v = (inputSLRatio.value || "").trim();
        if (
          (e.isTrusted || userTyping) &&
          /^-\d{2}$/.test(v) &&
          v !== desiredRaw
        ) {
          desiredRaw = v;
        }
      });

      // helper: simulate typing / user interaction when setting value
      const simulateTyping = (el, newValue) => {
        if (!el) return;
        if (DEBUG)
          console.log("[bingx-autosl] simulateTyping ->", { el, newValue });
        try {
          el.focus();
        } catch (err) {}
        el.value = newValue;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        ["keydown", "keypress", "keyup"].forEach((t) =>
          el.dispatchEvent(new KeyboardEvent(t, { bubbles: true })),
        );
        try {
          el.blur();
        } catch (err) {}
        // read back the site's computed SL Ratio shortly after updating slTrigger
        setTimeout(() => {
          try {
            const siteVal = (inputSLRatio.value || "").trim();
            slRatioFromSite = siteVal;
            if (DEBUG)
              console.log("[bingx-autosl] siteComputedSLRatio ->", siteVal);
          } catch (e) {
            if (DEBUG)
              console.warn("[bingx-autosl] failed to read site SL Ratio", e);
          }
        }, 100);
      };

      // If the user is editing the SL Ratio input, avoid stealing focus.
      // Queue an slTrigger update to apply when the user blurs the ratio input.
      let pendingSlTriggerValue = null;
      inputSLRatio.addEventListener("blur", () => {
        if (pendingSlTriggerValue && slTrigger) {
          if (DEBUG)
            console.log(
              "[bingx-autosl] Applying pending slTrigger value on blur:",
              pendingSlTriggerValue,
            );
          // If the auto checkbox exists and is still checked, don't auto-apply on blur.
          if (autoCheckboxInput && autoCheckboxInput.checked) {
            if (DEBUG)
              console.log(
                "[bingx-autosl] pending value retained because Auto SL Trigger is checked",
              );
          } else {
            simulateTyping(slTrigger, pendingSlTriggerValue);
            pendingSlTriggerValue = null;
          }
        }
      });

      // If the injected checkbox is toggled off, apply any queued value immediately.
      if (autoCheckboxInput) {
        autoCheckboxInput.addEventListener("change", (e) => {
          if (
            !autoCheckboxInput.checked &&
            pendingSlTriggerValue &&
            slTrigger
          ) {
            if (DEBUG)
              console.log(
                "[bingx-autosl] Auto checkbox unchecked — applying queued value",
                pendingSlTriggerValue,
              );
            simulateTyping(slTrigger, pendingSlTriggerValue);
            pendingSlTriggerValue = null;
          }
        });
      }

      const checkValues = () => {
        const rawRatio = desiredRaw;
        if (!rawRatio) return; // nothing accepted yet

        // remove first character, then parse integer
        const cleanedRatioStr = rawRatio.slice(1);
        const slRatioInt = parseIntFromString(cleanedRatioStr);

        // find price div and parse integer
        const priceDiv = document.querySelector(
          "div.rtl-text.price.number.dynamic-text",
        );
        const priceRaw = priceDiv ? priceDiv.textContent.trim() : "";
        const priceNum = priceRaw.replace(/[^\d.-]/g, "");
        const priceVal = priceNum ? parseFloat(priceNum) : NaN;

        // compute decimal fraction (previous behavior): map input digits to fractional
        // value. e.g. '40' -> 40/10000 = 0.004 (0.4%).
        const decimal = Number.isFinite(slRatioInt) ? slRatioInt / 10000 : NaN;

        // determine if 'Long' option is selected
        const label = document.querySelector(
          "label.bx-check-radio.bx-check-radio-color__default",
        );
        const isLong = label
          ? label.classList.contains("bx-check-radio__checked")
          : false;

        // calculate and set slTrigger value
        if (
          Number.isFinite(decimal) &&
          Number.isFinite(priceVal) &&
          slTrigger
        ) {
          const computed = isLong
            ? priceVal * (1 - decimal)
            : priceVal * (1 + decimal);
          // format computed value using the same number of decimals as the price display
          const priceDecimals =
            priceNum && priceNum.includes(".")
              ? priceNum.split(".")[1].length
              : 0;
          const computedStr =
            priceDecimals > 0
              ? computed.toFixed(priceDecimals)
              : String(Math.floor(computed));
          if (DEBUG)
            console.log("[bingx-autosl] compute", {
              priceRaw,
              priceNum,
              priceVal,
              priceDecimals,
              rawRatio,
              slRatioInt,
              decimal,
              isLong,
              computed,
              computedStr,
              autoCheckboxChecked: !!(
                autoCheckboxInput && autoCheckboxInput.checked
              ),
              activeElement:
                document.activeElement && document.activeElement.tagName,
            });
          // If the Auto SL Trigger checkbox is checked, queue the update instead of simulating typing.
          if (autoCheckboxInput && !autoCheckboxInput.checked) {
            pendingSlTriggerValue = computedStr;
            if (DEBUG)
              console.log(
                "[bingx-autosl] queued slTrigger value",
                pendingSlTriggerValue,
              );
          } else {
            pendingSlTriggerValue = null;
            simulateTyping(slTrigger, computedStr);
          }
        }
      };

      // start monitoring every second
      checkValues();
      const monitorId = setInterval(checkValues, 1000);

      // stop monitoring if the inputSLRatio is removed from DOM
      const removalObserver = new MutationObserver(() => {
        if (!document.contains(inputSLRatio)) {
          clearInterval(monitorId);
          removalObserver.disconnect();
        }
      });
      removalObserver.observe(document.documentElement || document.body, {
        childList: true,
        subtree: true,
      });
    })
    .catch((err) => console.warn(err.message));
})();
