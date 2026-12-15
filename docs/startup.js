(() => {
  "use strict";
  const assets = [...document.querySelectorAll("script[data-load-symbols]")];
  const retryButtons = [...document.querySelectorAll("[data-retry-load]")];
  const messages = [document.getElementById("status"), document.getElementById("found")];
  let started = false;
  let retrying = false;

  document.getElementById("lookup-form").addEventListener("submit", event => event.preventDefault());

  function missingAssets() {
    return assets.filter(asset => asset.dataset.loadSymbols.split(" ").some(name => globalThis[name] == null));
  }

  function show(message, retry = false) {
    for (const status of messages) status.textContent = message;
    for (const button of retryButtons) {
      button.hidden = !retry;
      button.disabled = retrying;
    }
  }

  function finishLoading(retried = false) {
    const missing = missingAssets();
    if (missing.length) {
      if (!globalThis.ErjianStartApp && document.getElementById("lookup-first-table").childElementCount) {
        show("页面资源版本不一致。输入仍在此页，请重新打开网页。");
        return;
      }
      const files = missing.map(asset => new URL(asset.src).pathname.split("/").pop()).join("、");
      show((retried ? "重试失败" : "字库加载失败") + "（" + files + "）。当前输入已保留。", true);
      return;
    }
    try {
      globalThis.ErjianStartApp();
    } catch (error) {
      console.error(error);
      show("查字和转换初始化失败。当前输入已保留，请重开网页。");
      return;
    }
    started = true;
    for (const button of retryButtons) button.hidden = true;
  }

  function retryScript(asset) {
    return new Promise(resolve => {
      const script = document.createElement("script");
      const url = new URL(asset.src);
      url.searchParams.set("retry", Date.now());
      script.src = url.href;
      const done = () => { script.remove(); resolve(); };
      script.addEventListener("load", done, {once:true});
      script.addEventListener("error", done, {once:true});
      document.head.append(script);
    });
  }

  async function retry() {
    if (started || retrying) return;
    retrying = true;
    show("正在重新加载字库，当前输入已保留。", true);
    for (const asset of missingAssets()) await retryScript(asset);
    retrying = false;
    finishLoading(true);
  }

  for (const button of retryButtons) button.addEventListener("click", retry);
  document.addEventListener("DOMContentLoaded", () => finishLoading(), {once:true});
  globalThis.ErjianStartupAttached = true;
})();
