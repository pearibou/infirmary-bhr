// Keep IANA identifiers in storage and calculations. Ranges can span both seasons.
export function zoneLabel(timeZone, date = new Date(), style = 'long'){
  try{
    const parts=new Intl.DateTimeFormat('en-US',{timeZone,timeZoneName:style}).formatToParts(date);
    return parts.find(part=>part.type==='timeZoneName').value;
  }catch{
    if(style==='longGeneric')return zoneLabel(timeZone,date);
    return 'Unknown time zone';
  }
}
export function rangeZoneLabel(timeZone){
  return zoneLabel(timeZone,new Date(),'longGeneric');
}
