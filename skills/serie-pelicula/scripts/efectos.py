# Efectos de sonido hechos aquí: naturaleza, pasos, espada, energía, criatura.
import numpy as np, glob
from scipy.signal import butter,sosfilt,resample,fftconvolve
from scipy.io import wavfile
SR=32000; VOCES='voces/*.wav' # de dónde sale el murmullo de la gente
R=np.random.default_rng(9)
def flt(x,t,q,o=2): return sosfilt(butter(o,q,btype=t,fs=SR,output='sos'),x)
def ru(d): return R.normal(size=int(d*SR))
def tt(d): return np.arange(int(d*SR))/SR
def lento(d,v=.5,n0=.6): 
    k=max(4,int(d*v)+4); return np.interp(np.linspace(0,k-1,int(d*SR)),np.arange(k),R.uniform(n0,1,k))
def borde(y,a=.25,b=.35):
    t=np.arange(len(y))/SR; return y*np.minimum(1,t/a)*np.minimum(1,np.maximum(0,len(y)/SR-t)/b)
def viento(d,f=1.): x=ru(d); return borde((flt(x,'band',[180,620])*lento(d,.7,.25)+.4*flt(x,'band',[700,1900])*lento(d,.9,.1)**2)*.55*f)
def cascada(d): x=ru(d); return borde(flt(x,'band',[350,5200])*.18+flt(x,'low',240)*.35)
def lluvia(d):
    y=flt(ru(d),'high',1500)*.12
    for _ in range(int(d*90)): 
        i=R.integers(0,max(1,len(y)-900)); q=np.arange(700)/SR; y[i:i+700]+=np.sin(2*np.pi*R.uniform(1500,5200)*q)*np.exp(-q*220)*R.uniform(.02,.12)
    return borde(y)
def fuego(d):
    y=flt(ru(d),'band',[90,520])*.25*lento(d,5,.4)
    for _ in range(int(d*16)): i=R.integers(0,max(1,len(y)-500)); y[i:i+400]+=flt(R.normal(size=400),'high',1800)*np.exp(-np.arange(400)/60)*R.uniform(.05,.4)
    return borde(y)
def temblor(d): return borde(flt(ru(d),'low',85,3)*2.6*lento(d,6,.5)+flt(ru(d),'band',[120,420])*.18*lento(d,8,.1),.15,.6)
def trueno(v=1.,d=3.4): t=tt(d); return v*(flt(ru(d),'low',160,2)*2.2*np.exp(-t*1.1)*(1+.6*lento(d,7,0))+flt(ru(d),'band',[300,4200])*np.exp(-t*16)*.9)
def rayos(d):
    y=np.zeros(int(d*SR)); 
    for _ in range(int(d*26)): i=R.integers(0,max(1,len(y)-1300)); n=R.integers(120,1200); y[i:i+n]+=flt(R.normal(size=n),'high',2400)*np.exp(-np.arange(n)/(n/3))*R.uniform(.1,.6)
    t=tt(d); return borde(y+.10*np.sign(np.sin(2*np.pi*58*t))*lento(d,14,0)+.05*np.sin(2*np.pi*116*t)*lento(d,9,.2),.03,.2)
def paso(v=1.,piedra=True): t=tt(.22); return v*(np.sin(2*np.pi*92*t)*np.exp(-t*46)*.6+flt(ru(.22),'band',[500,3800] if piedra else [180,1200])*np.exp(-t*58)*.5+.25*np.roll(flt(ru(.22),'band',[1400,5200])*np.exp(-t*70),int(.055*SR)))
def pasos(d,cada=.55,v=1.,piedra=True):
    y=np.zeros(int((d+.4)*SR)); t=.1
    while t<d-.05: p=paso(v*R.uniform(.75,1),piedra); i=int(t*SR); y[i:i+len(p)]+=p; t+=cada*R.uniform(.95,1.05)
    return y
def barre(d):
    y=np.zeros(int((d+.6)*SR)); t=.1
    while t<d-.4: n=int(.5*SR); e=np.sin(np.pi*np.arange(n)/n)**1.5; i=int(t*SR); y[i:i+n]+=flt(R.normal(size=n),'band',[1700,7000])*e*.3; t+=.95
    return y
def tela(d,v=1.):
    y=np.zeros(int((d+.4)*SR)); t=R.uniform(0,.2)
    while t<d-.2: n=int(R.uniform(.08,.2)*SR); i=int(t*SR); y[i:i+n]+=flt(R.normal(size=n),'band',[220,1500])*np.sin(np.pi*np.arange(n)/n)*R.uniform(.1,.35)*v; t+=R.uniform(.12,.4)
    return y
def soplo(d=.55,a=300,b=3400,v=1.):
    t=tt(d); x=ru(d); y=sum(flt(x,'band',[c,c*1.6])*np.exp(-((t/d-(.25+.12*i))/.17)**2) for i,c in enumerate(np.geomspace(a,b/1.6,5))); return v*y*.9
def metal(v=1.,d=1.6,g=1850): t=tt(d); return v*(sum(np.sin(2*np.pi*g*q*t+i)*np.exp(-t*(3+1.6*i))/(1+i*.5) for i,q in enumerate((1,1.47,2.09,2.72,3.6)))*.28+flt(ru(d),'high',3000)*np.exp(-t*24)*.4)
def desenvaina(): n=int(.55*SR); e=np.linspace(0,1,n)**2; return np.r_[flt(R.normal(size=n),'band',[2600,9000])*e*.35,metal(.6,1.4,2300)]
def hielo(d=1.6,v=1.):
    y=np.zeros(int(d*SR)); 
    for _ in range(70): i=int(R.beta(1,3)*(len(y)-3500)); q=np.arange(3400)/SR; y[i:i+3400]+=np.sin(2*np.pi*R.uniform(2200,9000)*q)*np.exp(-q*R.uniform(20,60))*R.uniform(.03,.2)
    t=tt(d); return v*(y+flt(ru(d),'high',2600)*np.exp(-t*13)*.5)
def golpe(v=1.,d=2.6): t=tt(d); ph=2*np.pi*np.cumsum(34+70*np.exp(-t*16))/SR; return v*np.tanh(1.8*(np.sin(ph)*np.exp(-t*1.7)+flt(ru(d),'low',900)*np.exp(-t*4.4)*1.6+flt(ru(d),'band',[900,5200])*np.exp(-t*20)*.6))
def piedras(d=1.8,v=1.):
    y=np.zeros(int((d+.3)*SR))
    for _ in range(26): p=paso(R.uniform(.2,.9)); i=int(R.beta(1.2,2.4)*d*SR); k=resample(p,int(len(p)*R.uniform(.7,1.8))); n=min(len(k),len(y)-i); y[i:i+n]+=k[:n]
    return v*y
def energia(d,g=110,v=1.):
    t=tt(d); x=sum(np.sin(2*np.pi*g*k*(1+.002*np.sin(2*np.pi*(.5+k*.1)*t))*t+k)/k for k in (1,2,3,5,7)); return v*borde((x*.16+flt(ru(d),'band',[900,2800])*.12*lento(d,6,.1))*(.6+.4*np.sin(2*np.pi*3.1*t)),.3,.4)
def carga(d,v=1.):
    t=tt(d); ph=2*np.pi*np.cumsum(70*2**(3*(t/d)**1.6))/SR; return v*((np.sin(ph)+.5*np.sin(2*ph))*.25+flt(ru(d),'high',1200)*.25*(t/d)**2)*(t/d)**1.2
def rugido(d=2.8,v=1.):
    t=tt(d); g=70+26*np.sin(np.pi*t/d)+9*np.sin(2*np.pi*7*t); ph=2*np.pi*np.cumsum(g*(1+.10*flt(ru(d),'low',38)*3))/SR; x=2*((ph/(2*np.pi))%1)-1; x=x+.7*flt(ru(d),'band',[140,1500])*(1+np.sin(ph*.5))
    y=1.2*flt(x,'band',[170,520])+.9*flt(x,'band',[620,1150])+.4*flt(x,'band',[1800,2900]); return v*np.tanh(1.6*y)*np.sin(np.pi*np.clip(t/d,0,1))**.6
def grito(d=1.9,v=1.,g0=190):
    t=tt(d); g=g0*(1+.35*np.sin(np.pi*np.clip(t/d,0,1)))*(1+.012*np.sin(2*np.pi*6*t)); ph=2*np.pi*np.cumsum(g*(1+.03*flt(ru(d),'low',60)*2))/SR; x=2*((ph/(2*np.pi))%1)-1+.25*ru(d)
    y=1.0*flt(x,'band',[620,900])+.75*flt(x,'band',[1050,1450])+.35*flt(x,'band',[2300,2900]); return v*np.tanh(1.5*y)*np.minimum(1,t/.07)*np.minimum(1,(d-t)/.5)
def latido(v=1.): t=tt(.7); b=lambda a:np.where(t>a,np.sin(2*np.pi*52*(t-a))*np.exp(-np.maximum(0,t-a)*17),0); return v*(b(0)+.7*b(.22))
_ban=None
def murmullo(d,v=1.,alegre=False):
    """Gente de fondo: las mismas voces del capítulo, troceadas, cambiadas de tono y encimadas hasta que no se entiende nada."""
    global _ban
    if _ban is None:
        _ban=[]
        for f in sorted(glob.glob(VOCES)):
            r,x=wavfile.read(f); x=x.astype('f4')/32768; x=x if x.ndim==1 else x[:,0]; _ban.append(resample(x,int(len(x)*SR/r)))
        if not _ban: _ban=[sum(risa(1.2,1,g) for g in (130,190))]
    y=np.zeros(int((d+1)*SR))
    for _ in range(int(d*(11 if alegre else 7))+6):
        s=_ban[R.integers(len(_ban))]; n=int(R.uniform(.25,.7)*SR); 
        if len(s)<n+10: continue
        a=R.integers(0,len(s)-n); q=s[a:a+n]*np.hanning(n); q=resample(q,int(n*R.uniform(.72,1.25) if not alegre else n*R.uniform(.6,1.0))); i=R.integers(0,max(1,len(y)-len(q))); y[i:i+len(q)]+=q*R.uniform(.2,1)
    y=flt(flt(y,'low',2600),'high',220); ir=ru(1.1)*np.exp(-tt(1.1)*4.5); y=.35*y+fftconvolve(y,ir/np.sqrt((ir**2).sum()))[:len(y)]*.7; return v*borde(y[:int(d*SR)],.3,.4)
def risa(d=1.8,v=1.,g0=170):
    """Carcajada: golpes de aire «ja ja» con formantes de a."""
    y=np.zeros(int((d+.3)*SR)); t=.03; k=0
    while t<d-.12:
        n=int(.12*SR); q=np.arange(n)/SR; g=g0*(1.35-.05*k)*(1+.05*np.sin(40*q)); x=2*((np.cumsum(g)/SR)%1)-1; e=np.sin(np.pi*q/.12)**.7; z=(flt(x,'band',[650,950])+.7*flt(x,'band',[1100,1500])+.25*flt(R.normal(size=n),'band',[900,3800]))*e; i=int(t*SR); y[i:i+n]+=z*(1-.05*k); t+=R.uniform(.16,.2); k=min(k+1,12)
    return v*y
def risas(d,v=1.): 
    y=np.zeros(int((d+1.2)*SR))
    for _ in range(6): r=risa(R.uniform(d*.5,d*.95),R.uniform(.3,.9),R.choice([135,155,180,225,260,290])); i=int(R.uniform(0,.35)*SR); n=min(len(r),len(y)-i); y[i:i+n]+=r[:n]
    return v*y*.5
def cueva(d):
    y=flt(ru(d),'low',130)*.7
    for _ in range(int(d*1.1)+1): i=R.integers(0,max(1,len(y)-9000)); q=np.arange(8000)/SR; y[i:i+8000]+=np.sin(2*np.pi*R.uniform(700,1500)*q*(1+q*2))*np.exp(-q*26)*.16
    return borde(y)
def cosmos(d): t=tt(d); return borde(sum(np.sin(2*np.pi*q*t+np.sin(2*np.pi*.13*k*t)*3)*(.5+.5*np.sin(2*np.pi*(.11+.05*k)*t+k)) for k,q in enumerate((55,82.4,110,164.8,220.5)))*.11+flt(ru(d),'band',[1800,5200])*.03*lento(d,.8,.1),.5,.7)
def noche(d):
    t=tt(d); g=(np.sin(2*np.pi*4300*t)*(np.sin(2*np.pi*17*t)>.2)*(np.sin(2*np.pi*.9*t)>-.2))*.035; return borde(flt(g,'band',[3000,6500])+flt(ru(d),'band',[160,700])*.12*lento(d,.5,.3))
def pajaros(d):
    y=np.zeros(int(d*SR))
    for _ in range(int(d*1.6)+1):
        f0=R.uniform(2300,4200); i=R.integers(0,max(1,len(y)-14000))
        for k in range(R.integers(2,5)): q=np.arange(2600)/SR; j=i+k*3300; n=min(2600,len(y)-j); y[j:j+max(0,n)]+=(np.sin(2*np.pi*(f0*q+R.uniform(-9000,9000)*q*q))*np.hanning(2600))[:max(0,n)]*R.uniform(.05,.2)
    return y
def sombra(d): t=tt(d); return borde((np.sin(2*np.pi*38*t)+.7*np.sin(2*np.pi*40.7*t)+.4*np.sin(2*np.pi*57*t))*.3+flt(ru(d),'band',[300,900])*.12*lento(d,.7,0),.5,.6)
def mar(d): t=tt(d); return borde(flt(ru(d),'band',[200,2600])*(.25+.75*np.sin(np.pi*t/5.5)**2)*.4)
def ciudad(d): return borde(flt(ru(d),'low',420)*.5*lento(d,.5,.5)+flt(ru(d),'band',[600,1600])*.05)
def puerta(): n=int(.5*SR); q=np.arange(n)/SR; return np.r_[flt(R.normal(size=n),'band',[300,900])*np.sin(np.pi*q/.5)*.15*(np.sin(2*np.pi*31*q)>0),paso(1.4)]
