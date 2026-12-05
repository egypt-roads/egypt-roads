// places.js (v1.1.59): small local village list. Easy to extend: add one row.
// ar/en = name shown on the map and in search. alt = other spellings people type (also OSM's wrong spelling).
// hide = the exact wrong OSM label to hide on the base map. area = shown under the name in search results.
// lon/lat: Tarfaya = centre of OSM area way 722185857 (verified). Shanbab = Nominatim admin area centre (approximate, village node is ~300 m away).
(function(g){
g.LOCAL_PLACES=[
 {ar:'الطرفاية',en:'El Tarfaya',alt:['الطرفايه','طرفاية','tarfaya','el tarfaya'],hide:[],area:'البدرشين، الجيزة',lon:31.2762958,lat:29.8240271},
 {ar:'الشنباب',en:'El Shanbab',alt:['الشمباب','شنباب','shanbab','el shanbab','shamba'],hide:['الشمباب'],area:'البدرشين، الجيزة',lon:31.2512577,lat:29.8265087},
 // v1.1.63: the other 5 Badrashin-markaz villages that have no OSM place node. Coordinates cross-checked 5 Dec 2026:
 // العزيزية = OSM neighbourhood way 233049568 centroid, GeoNames 361488 agrees (~800 m). نزلة الشوبك = OSM village node 768779075
 //   (named نزلة الجابرية there; official name per giza.gov.eg is نزلة الشوبك; GeoNames 351197 agrees ~700 m). زاوية دهشور = GeoNames 346090,
 //   confirmed by OSM school streets. مزغونة = GeoNames 360703 (low precision) + OSM شارع شرق مزغونة; approximate. منشأة كاسب = OSM
 //   neighbourhood way 725411444 centroid (OSM-only source).
 {ar:'العزيزية',en:'El Aziziya',alt:['العزيزيه','aziziya','el aziziya'],hide:[],area:'البدرشين، الجيزة',lon:31.25595,lat:29.8731},
 {ar:'نزلة الشوبك',en:'Nazlet El Shobak',alt:['نزلة الجابرية','الجابرية','nazlet el shobak','nazlat al jabiriyah'],hide:['نزلة الجابرية'],area:'البدرشين، الجيزة',lon:31.29028,lat:29.7815},
 {ar:'زاوية دهشور',en:'Zawyet Dahshur',alt:['زاويه دهشور','zawyet dahshur','zawiyat dahshur'],hide:[],area:'البدرشين، الجيزة',lon:31.23194,lat:29.7496},
 {ar:'مزغونة',en:'Mazghuna',alt:['مزغونه','المزغونة','mazghuna'],hide:[],area:'البدرشين، الجيزة',lon:31.2562,lat:29.7496},
 {ar:'منشأة كاسب',en:'Monshaat Kasb',alt:['منشاه كاسب','منشأه كاسب','monshaat kasb'],hide:[],area:'البدرشين، الجيزة',lon:31.22296,lat:29.72113},
];
})(typeof window!=='undefined'?window:globalThis);
