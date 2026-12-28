# Banda sonora original de una serie épica china: guzheng (Karplus-Strong), erhu, dizi, coro, cuerdas graves, taiko y gong. Todo sintetizado.
import numpy as np, sys, json
from scipy.signal import butter,sosfilt,lfilter,fftconvolve
from scipy.io import wavfile
SR=32000; R=np.random.default_rng(5)
f=lambda m:440*2**((m-69)/12)
def flt(x,t,q,o=2): return sosfilt(butter(o,q,btype=t,fs=SR,output='sos'),x)
def guzheng(m,d=2.6,v=1.,vib=.0):
    n=int(d*SR); fr=f(m); N=int(SR/fr); b=np.zeros(n); e=R.uniform(-1,1,N); e=flt(np.r_[e,np.zeros(64)],'low',min(9000,fr*14))[:N]; b[:N]=e
    y=lfilter([1],np.r_[1,np.zeros(N-1),-.498*(1-.0004*(m-50)),-.498*(1-.0004*(m-50))],b)
    y=y+.25*flt(y,'band',[fr*1.8,min(fr*6,SR*.45)]); t=np.arange(n)/SR; y*=np.minimum(1,(d-t)/.3)
    if vib: # ligado: sube la nota al final, como al apretar la cuerda
        p=t+vib*.0009*np.sin(2*np.pi*5.2*t)*np.clip((t-.25)/.4,0,1); y=np.interp(p,t,y)
    return v*y/np.abs(y).max()
def erhu(m,d,v=1.,desde=None):
    n=int(d*SR); t=np.arange(n)/SR; g=np.full(n,f(m)); 
    if desde: g*=2**((desde-m)/12*np.exp(-t/.07))
    g*=1+.011*np.sin(2*np.pi*(5.4+.5*np.sin(t))*t)*np.clip((t-.18)/.35,0,1); ph=2*np.pi*np.cumsum(g)/SR
    y=sum(np.sin(k*ph)*(1/k**1.15)*(1.6 if k in(3,4,5) else 1) for k in range(1,13)); y+=.05*flt(R.normal(size=n),'band',[1500,5000])
    y=flt(flt(y,'high',260),'low',4800); e=np.minimum(1,t/.11)*np.minimum(1,np.maximum(0,d-t)/.16)*(.82+.18*np.sin(np.pi*np.clip(t/d,0,1))); return v*y*e/6
def dizi(m,d,v=1.):
    n=int(d*SR); t=np.arange(n)/SR; g=f(m)*(1+.007*np.sin(2*np.pi*5*t)*np.clip((t-.2)/.4,0,1)); ph=2*np.pi*np.cumsum(g)/SR
    y=np.sin(ph)+.35*np.sin(2*ph)+.18*np.sin(3*ph)+.1*flt(R.normal(size=n),'band',[f(m)*.9,min(f(m)*4,SR*.45)]); return v*y*np.minimum(1,t/.07)*np.minimum(1,np.maximum(0,d-t)/.12)/2.2
def cuerdas(ms,d,v=1.,at=1.2,re=1.4,br=1600):
    n=int(d*SR); t=np.arange(n)/SR; y=np.zeros(n)
    for m in ms:
        for c in (-.09,-.03,.04,.1):
            ph=2*np.pi*f(m+c)*t+R.uniform(0,6); y+=2*((ph/(2*np.pi))%1)-1
    y=flt(y,'low',br,2)/len(ms)/4; return v*y*np.minimum(1,t/at)*np.minimum(1,np.maximum(0,d-t)/re)
def coro(ms,d,v=1.,at=1.):
    n=int(d*SR); t=np.arange(n)/SR; y=np.zeros(n)
    for m in ms:
        for c in (-.12,-.05,.03,.11):
            g=f(m+c)*(1+.006*np.sin(2*np.pi*(4.6+c*3)*t+R.uniform(0,6))); y+=2*((np.cumsum(g)/SR+R.uniform())%1)-1
    y=sum(q*flt(y,'band',[a,b]) for a,b,q in ((480,760,1),(950,1350,.7),(2300,3000,.25)))/len(ms)/2.2; return v*y*np.minimum(1,t/at)*np.minimum(1,np.maximum(0,d-t)/1.2)
def taiko(v=1.,d=1.4,g=62):
    n=int(d*SR); t=np.arange(n)/SR; ph=2*np.pi*np.cumsum(g*(1+1.4*np.exp(-t*26)))/SR; y=np.sin(ph)*np.exp(-t*3.6)+.35*np.sin(2.31*ph)*np.exp(-t*8); k=flt(R.normal(size=n),'band',[180,2600])*np.exp(-t*55)*.8; return v*(np.tanh(1.5*y)+k)
def aro(v=1.): n=int(.12*SR); t=np.arange(n)/SR; return v*flt(R.normal(size=n),'band',[900,5200])*np.exp(-t*70)
def gong(v=1.,d=6.,g=88):
    n=int(d*SR); t=np.arange(n)/SR; y=sum(np.sin(2*np.pi*g*q*(1+.0012*np.sin(3*t))*t+R.uniform(0,6))*np.exp(-t*(.5+.16*i))*(1-np.exp(-t*(3+2*i)))/(1+.25*i) for i,q in enumerate((1,1.51,2.06,2.74,3.39,4.21,5.43,6.8))); return v*y/3*np.minimum(1,(d-t)/.6)
def sube(d,v=1.):
    n=int(d*SR); t=np.arange(n)/SR; x=R.normal(size=n); y=sum(flt(x,'band',[a,a*1.7])*np.clip(t/d*5-i,0,1) for i,a in enumerate((180,420,950,2100,4600))); return v*y*(t/d)**2*.35
class Pista:
    def __init__(s,d): s.x=np.zeros((int((d+6)*SR),2)); s.r=np.zeros((int((d+6)*SR),2))
    def pon(s,y,t,v=1.,pan=0.,rev=.3):
        i=int(t*SR); 
        if i<0: y=y[-i:]; i=0
        n=min(len(y),len(s.x)-i); 
        if n<=0: return
        g=np.array([np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)])*v*1.3; z=y[:n,None]*g; s.x[i:i+n]+=z*(1-rev*.4); s.r[i:i+n]+=z*rev
    def fin(s,d):
        n=int(2.8*SR); t=np.arange(n)/SR; ir=np.stack([flt(R.normal(size=n),'low',5200)*np.exp(-t*2.1) for _ in (0,1)],1); ir/=np.sqrt((ir**2).sum(0)); y=s.x+np.stack([fftconvolve(s.r[:,c],ir[:,c])[:len(s.x)] for c in (0,1)],1)*.55; return y[:int(d*SR)]
# la menor pentatónica china (yu): A C D E G
PEN=[0,3,5,7,10]
def grado(k,base=57): return base+12*(k//5)+PEN[k%5]
TEMA=[(5,1),(7,1),(8,1.5),(7,.5),(6,1),(5,1),(3,2),(5,1),(6,1),(7,1.5),(6,.5),(5,1),(3,1),(2,2)]
AC=[(45,52,57,60),(41,48,57,60),(43,50,55,59),(40,47,55,59)]
def tema(P,t,neg,inst,v=.5,oct=0,pan=.1,hasta=1e9,rep=1):
    ant=None
    for _ in range(rep):
        for g,d in TEMA:
            if t+d*neg>hasta: return t
            m=grado(g)+oct; P.pon(inst(m,d*neg*1.04,1.,ant) if inst is erhu else inst(m,d*neg*1.02),t,v,pan,.45); ant=m; t+=d*neg
    return t
def arpegio(P,a,b,neg,v=.3,dens=2):
    t=a; k=0
    while t<b-.1:
        ac=AC[int((t-a)/(neg*4))%4]; n=[ac[0],ac[1],ac[2],ac[3],ac[2]+12,ac[3],ac[2],ac[1]][k%8]; P.pon(guzheng(n+12,1.8,R.uniform(.7,1)),t+R.uniform(0,.012),v,-.35+.1*(k%8),.4); t+=neg/dens; k+=1
def glis(P,t,v=.4,sube_=True,n=13):
    for i in range(n): P.pon(guzheng(grado(i if sube_ else n-i,57),1.6),t+i*.045,v*(.5+.5*i/n),-.6+1.2*i/n,.5)
def colchon(P,a,b,comp,v=.5,co=0.,br=1300):
    t=a;k=0
    while t<b-.2:
        d=min(comp,b-t); ac=AC[k%4]; P.pon(cuerdas((ac[0]-12,ac[0],ac[1],ac[2]),d+1.2,1,.9,1.3,br),t,v,0,.4)
        if co: P.pon(coro((ac[1]+12,ac[2]+12),d+1.,1,1.),t,co,.1,.6)
        t+=comp;k+=1
def tambores(P,a,b,neg,v=.6,pat='x..x..x.x..x.xxx'):
    t=a;k=0
    while t<b-.05:
        c=pat[k%len(pat)]
        if c=='x': P.pon(taiko(1,1.2,62 if k%8==0 else 78),t,v*(1 if k%8==0 else .6),-.15 if k%2 else .15,.35)
        if k%4==2: P.pon(aro(),t,v*.35,.4,.3)
        t+=neg/2;k+=1
def compone(secciones,dur):
    """secciones: [{a,b,tipo}] con tipo: apertura, tension, triste, misterio, duelo, revelacion, despertar, epico, sombra, final"""
    P=Pista(dur)
    for s in secciones:
        a,b,k=s['a'],s['b'],s['tipo']; d=b-a
        if k=='apertura': P.pon(gong(),a,.5); colchon(P,a,b,4,.6,.35); arpegio(P,a+1,b,.72,.32); tema(P,a+4,.62,erhu,.55,12,.15,b); tambores(P,a+8,b,.72,.4,'x...x.x.')
        elif k=='gloria': colchon(P,a,b,3.2,.55,.5,1900); tambores(P,a,b,.6,.55,'x..xx.x.'); tema(P,a+.4,.5,dizi,.3,24,-.2,b); glis(P,a,.4)
        elif k=='tension': colchon(P,a,b,5,.5,0,700); [P.pon(taiko(1,1.6,48),a+i*2.2,.35,0,.5) for i in range(int(d/2.2)+1)]; [P.pon(guzheng(grado(q,45),2.6,1,1),a+1.1+i*2.9,.34,-.3,.6) for i,q in enumerate(np.tile([3,2,5,1],9)) if 1.1+i*2.9<d-1]
        elif k=='triste': colchon(P,a,b,5,.42,.22,1000); tema(P,a+.6,.86,erhu,.55,12,.1,b); arpegio(P,a,b,1.05,.2,1)
        elif k=='duelo': tambores(P,a,b,.46,.7,'x.xx..x.x.xxx.xx'); colchon(P,a,b,3,.55,.15,1500); [P.pon(cuerdas((45,57),.2,1,.01,.1,2600),a+i*.23,.35*(1 if i%4==0 else .6),.2,.2) for i in range(int(d/.23))]; tema(P,a+1.8,.44,erhu,.42,12,.2,b)
        elif k=='misterio': colchon(P,a,b,6,.4,.35,600); [P.pon(guzheng(grado(q,57),3.2,1,1.4),a+.8+i*2.1,.3,(-1)**i*.4,.75) for i,q in enumerate(np.tile([7,5,8,4,6],9)) if .8+i*2.1<d-1.2]; tema(P,a+3,1.05,dizi,.2,12,.3,b)
        elif k=='revelacion': P.pon(gong(1,7,70),a,.55); colchon(P,a,b,5,.5,.55,900); arpegio(P,a+2,b,.95,.2); tema(P,a+5,.9,erhu,.38,12,.1,b)
        elif k=='despertar': P.pon(sube(min(6,d*.4)),a+max(0,d*.4-6),.26); tambores(P,a,a+d*.4,.8,.5,'x.x.'); m=a+d*.4; P.pon(gong(1.2,7,60),m,.9); tambores(P,m,b,.46,.85,'x.xxx.x.x.xxx.xx'); colchon(P,a,m,4,.45,.3,900); colchon(P,m,b,2.8,.8,.9,2600); tema(P,m+.3,.5,erhu,.5,12,.1,b); tema(P,m+.3,.5,dizi,.25,24,-.2,b); glis(P,m-.6,.5)
        elif k=='sombra': colchon(P,a,b,5,.55,.4,420); [P.pon(taiko(1,2,40),a+i*1.9,.5,0,.7) for i in range(int(d/1.9)+1)]; P.pon(gong(1,6,52),a,.45)
        elif k=='final': colchon(P,a,b,4,.65,.6,1900); tema(P,a+.5,.7,erhu,.6,12,0,b); arpegio(P,a,b,.7,.28); tambores(P,a+3,b-2.2,.7,.5,'x..x..x.'); P.pon(gong(1,6),max(a,b-5),.5)
    y=P.fin(dur); return y
if __name__=='__main__':
    y=compone([dict(a=0,b=14,tipo='apertura'),dict(a=14,b=26,tipo='triste'),dict(a=26,b=40,tipo='duelo'),dict(a=40,b=58,tipo='despertar')],60); y=y/np.abs(y).max()*.8; wavfile.write('m.wav',SR,(y*32767).astype('i2')); print(np.sqrt((y**2).mean()))
