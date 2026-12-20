/**
 * Runs in <head> before the page paints: applies the saved light/dark mode and text size (see
 * src/lib/appearance.ts, which must stay in step with the key, class and percentages here).
 */
export const APPEARANCE_SCRIPT = `(function(){try{
var s=JSON.parse(localStorage.getItem("appearance-settings")||"{}");
var t=s.theme||"system";
var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);
var r=document.documentElement;
if(d)r.classList.add("dark");
r.style.colorScheme=d?"dark":"light";
var p={small:87.5,large:112.5,larger:125}[s.fontSize];
if(p)r.style.fontSize=p+"%";
}catch(e){}})();`;
