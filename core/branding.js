
    (function () {
      try {
        var saved = localStorage.getItem('sp_theme_v2');
        if (saved === 'light' || saved === 'dark') {
          document.documentElement.setAttribute('data-theme', saved);
        } else {
          document.documentElement.setAttribute('data-theme', 'light');
        }
      } catch (e) {}

      var brandAssets = {"horizontal-white": "{{ASSET:asset-2.svg}}", "symbol-white": "{{ASSET:asset-3.svg}}", "horizontal-black": "{{ASSET:asset-4.svg}}", "symbol-black": "{{ASSET:asset-1.svg}}"};
      window.syncBrandTheme = function () {
        var tone = document.documentElement.getAttribute('data-theme') === 'dark' ? 'white' : 'black';
        document.querySelectorAll('[data-brand-variant]').forEach(function(img) {
          img.src = brandAssets[img.dataset.brandVariant + '-' + tone];
        });
        document.getElementById('site-favicon').href = brandAssets['symbol-' + tone];
      };
      document.addEventListener('DOMContentLoaded', window.syncBrandTheme);
    })();
  