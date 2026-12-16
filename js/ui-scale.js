/* Vista cómoda (Fase D): aplica la escala de texto antes del primer pintado.
   Solo se persiste un nivel de interfaz ("aa_ui_scale=v1:<nivel>"); no se guarda
   ningún dato personal ni de la sesión. Si algo falla, el portal se ve normal. */
(function(){try{
 var levels={small:0.9,normal:1,comfortable:1.12,large:1.25,xlarge:1.4};
 var raw=localStorage.getItem('aa_ui_scale')||'';
 var level=raw.split(':')[1]||'normal';
 if(!Object.prototype.hasOwnProperty.call(levels,level))level='normal';
 document.documentElement.style.zoom=String(levels[level]);
 document.documentElement.dataset.aaScale=level;
}catch(e){}})();
