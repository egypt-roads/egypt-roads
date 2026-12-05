// places.js (v1.1.59): small local village list. Easy to extend: add one row.
// ar/en = name shown on the map and in search. alt = other spellings people type (also OSM's wrong spelling).
// hide = the exact wrong OSM label to hide on the base map. area = shown under the name in search results.
// lon/lat: Tarfaya = centre of OSM area way 722185857 (verified). Shanbab = Nominatim admin area centre (approximate, village node is ~300 m away).
(function(g){
g.LOCAL_PLACES=[
 {ar:'الطرفاية',en:'El Tarfaya',alt:['الطرفايه','طرفاية','tarfaya','el tarfaya'],hide:[],area:'البدرشين، الجيزة',lon:31.2762958,lat:29.8240271},
 {ar:'الشنباب',en:'El Shanbab',alt:['الشمباب','شنباب','shanbab','el shanbab','shamba'],hide:['الشمباب'],area:'البدرشين، الجيزة',lon:31.2512577,lat:29.8265087},
];
})(typeof window!=='undefined'?window:globalThis);
