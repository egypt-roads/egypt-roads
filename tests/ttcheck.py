import json,math,sys
def an(f):
    j=json.load(open(f));r=j['routes'][0]
    pts=[(p['longitude'],p['latitude']) for l in r['legs'] for p in l['points']]
    return r['guidance']['instructions'],pts
def brg(a,b):
    la1,la2=math.radians(a[1]),math.radians(b[1]);dl=math.radians(b[0]-a[0])
    y=math.sin(dl)*math.cos(la2);x=math.cos(la1)*math.sin(la2)-math.sin(la1)*math.cos(la2)*math.cos(dl)
    return (math.degrees(math.atan2(y,x))+360)%360
def dist(a,b):
    return math.hypot((a[0]-b[0])*95000,(a[1]-b[1])*111000)
def at(pts,i,back,m):
    # point ~m metres before/after index i
    s=0;j=i
    step=-1 if back else 1
    while 0<j+step<len(pts) and s<m:
        s+=dist(pts[j],pts[j+step]);j+=step
    return pts[j]
def tt_mod(a):
    if a is None:return None
    A=abs(a);mag='slight ' if A<30 else '' if A<140 else 'sharp '
    return ('right' if a>0 else 'left') if True else None, mag
ins,pts=an(sys.argv[1])
bad=0
for k,g in enumerate(ins):
    i=g['pointIndex'];a=g.get('turnAngleInDecimalDegrees')
    if g['instructionType'] in('LOCATION_DEPARTURE','LOCATION_ARRIVAL') or i<2 or i>=len(pts)-2:continue
    b0=brg(at(pts,i,True,40),pts[i]);b1=brg(pts[i],at(pts,i,False,40))
    d=((b1-b0+540)%360)-180
    geo='R' if d>8 else 'L' if d<-8 else 'S'
    appdir=None if a is None else ('R' if a>0 else 'L' if a<0 else 'S')
    man=g.get('maneuver','')
    mdir='R' if 'RIGHT' in man else 'L' if 'LEFT' in man else '-'
    flag=''
    if geo!='S' and appdir and appdir!=geo and abs(d)>20: flag+=' ANGLE_SIGN!=GEO'
    if geo!='S' and mdir!='-' and mdir!=geo and abs(d)>20: flag+=' MANEUVER!=GEO'
    if flag:bad+=1
    print(k,g['instructionType'],g.get('junctionType'),man,'angle',a,'geo',round(d),geo,g.get('street'),flag)
print('mismatches',bad)
