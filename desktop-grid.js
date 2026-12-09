const grid=document.querySelector('#desktop-icons');
const desktop=document.querySelector('.desktop');
const menu=document.querySelector('.menubar');
const launchers=[
 ['bhr-icon','medications-icon','vitals-icon','immunizations-icon','rundown-icon'],
 ['calendar-maker-icon','icd-lookup-icon','fax-icon']
];
const reserved=new Set([...launchers.flat(),'desktop-trash']);

function layoutDesktopIcons(){
 // Fill each viewport-height band from the right downward. Once all
 // columns are occupied, continue into another band on the desktop.
 const columnCount=Math.max(2,Math.floor((grid.clientWidth+8)/96));
 const rows=Math.max(5,Math.floor((innerHeight-menu.offsetHeight-124)/96));
 let slot=0;
 for(const icon of grid.children){
  if(reserved.has(icon.id))continue;
  let column,row;
  do{
   const band=Math.floor(slot/(rows*columnCount));
   column=Math.floor(slot/rows)%columnCount;
   row=band*rows+slot%rows;
   slot++;
  }while(row<(launchers[column]?.length||0));
  icon.style.gridColumn=String(column+1);
  icon.style.gridRow=String(row+1);
 }
 desktop.style.setProperty('--desktop-icon-height',grid.offsetHeight+'px');
}
new MutationObserver(layoutDesktopIcons).observe(grid,{childList:true});
const resize=new ResizeObserver(layoutDesktopIcons);
resize.observe(grid);
resize.observe(menu);
window.addEventListener('resize',layoutDesktopIcons);
layoutDesktopIcons();
