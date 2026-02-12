// ==UserScript==
// @name         BingX Auto Stop Loss Price Updater
// @namespace    http://tampermonkey.net/
// @version      0.1
// @description  Wait until span with text "SL Ratio" has an input as next sibling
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
      //console.log("SL Ratio input found:", inputSLRatio);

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

      const checkValues = () => {
        const rawRatio = (inputSLRatio.value || "").trim();
        if (rawRatio.length === 0 || rawRatio === "-") return; // nothing to do inputSLRatio input has a value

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

        // compute decimal fraction (0.00{slRatioInt}  → slRatioInt / 1000)
        const decimal = Number.isFinite(slRatioInt) ? slRatioInt / 10000 : NaN;

        // determine if 'Long' option is selected
        const label = document.querySelector(
          "label.bx-check-radio.bx-check-radio-color__default",
        );
        const isLong = label
          ? label.classList.contains("bx-check-radio__checked")
          : false;

        /* console.log(
          "slRatioInt:",
          slRatioInt,
          "priceInt:",
          priceInt,
          "isLong:",
          isLong,
          "slTrigger:",
          slTrigger,
        ); */

        // calculate and set slTrigger value
        if (
          Number.isFinite(decimal) &&
          Number.isFinite(priceVal) &&
          slTrigger
        ) {
          const computed = isLong
            ? priceVal * (1 - decimal)
            : priceVal * (1 + decimal);
          slTrigger.value = String(Math.floor(computed));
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
