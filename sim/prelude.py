# DAT ROBO simulator prelude: phần cứng ESP32 giả cho MicroPython chạy trong trình duyệt.
import sys, hw
_rt = __import__('time')

class _Mod:
  def __init__(self, **kw):
    for k in kw:
      setattr(self, k, kw[k])

class _Dummy:
  def __getattr__(self, n):
    return _Dummy()
  def __call__(self, *a, **k):
    return _Dummy()

# ---------- time ----------
def _stop():
  raise SystemExit
_irqs = {}
def _irq():
  if _irqs:
    ev = list(hw.irq_poll())
    for i in range(0, len(ev), 2):
      p = ev[i]
      lv = ev[i + 1]
      h = _irqs.get(p)
      if h and ((lv == 1 and (h[1] & 1)) or (lv == 0 and (h[1] & 2))):
        h[0](Pin(p))
def _sleep_ms(ms):
  if hw.sleep_ms(int(ms)):
    _stop()
  _irq()
def _sleep(s):
  _sleep_ms(s * 1000)
def _sleep_us(us):
  hw.sleep_us(int(us))
def _ticks_diff(a, b):
  d = (a - b) & 0x3FFFFFFF
  return d - 0x40000000 if d >= 0x20000000 else d
def _ticks_add(a, b):
  return (a + b) & 0x3FFFFFFF
sys.modules['time'] = _Mod(sleep=_sleep, sleep_ms=_sleep_ms, sleep_us=_sleep_us, ticks_ms=hw.ticks_ms, ticks_us=hw.ticks_us,
  ticks_cpu=hw.ticks_us, ticks_diff=_ticks_diff, ticks_add=_ticks_add, time=_rt.time, time_ns=_rt.time_ns,
  localtime=_rt.localtime, gmtime=_rt.gmtime, mktime=_rt.mktime)

# ---------- machine ----------
class Pin:
  IN = 0
  OUT = 1
  OPEN_DRAIN = 2
  PULL_UP = 2
  PULL_DOWN = 1
  IRQ_RISING = 1
  IRQ_FALLING = 2
  def __init__(self, id, mode=-1, pull=-1, value=None, drive=None):
    self.id = id
    hw.pin_cfg(id, mode, pull)
    if value is not None:
      self.value(value)
  def init(self, mode=-1, pull=-1, value=None, **k):
    hw.pin_cfg(self.id, mode, pull)
    if value is not None:
      self.value(value)
  def value(self, v=None):
    if v is None:
      return hw.pin_read(self.id)
    hw.pin_write(self.id, 1 if v else 0)
  def __call__(self, v=None):
    return self.value(v)
  def on(self):
    hw.pin_write(self.id, 1)
  def off(self):
    hw.pin_write(self.id, 0)
  def toggle(self):
    hw.pin_write(self.id, 0 if hw.pin_read(self.id) else 1)
  def irq(self, handler=None, trigger=3, **k):
    if handler is None:
      _irqs.pop(self.id, None)
    else:
      _irqs[self.id] = (handler, trigger)
      hw.irq_watch(self.id)

class ADC:
  ATTN_0DB = 0
  ATTN_2_5DB = 1
  ATTN_6DB = 2
  ATTN_11DB = 3
  WIDTH_9BIT = 0
  WIDTH_10BIT = 1
  WIDTH_11BIT = 2
  WIDTH_12BIT = 3
  def __init__(self, pin, atten=None):
    self.p = pin if isinstance(pin, int) else pin.id
    hw.adc_reg(self.p)
  def read(self):
    return hw.adc_read(self.p)
  def read_u16(self):
    return hw.adc_read(self.p) * 16
  def read_uv(self):
    return int(hw.adc_read(self.p) * 3300000 / 4095)
  def atten(self, a):
    pass
  def width(self, w):
    pass

class PWM:
  def __init__(self, pin, freq=1000, duty=0, duty_u16=None, duty_ns=None):
    self.p = pin.id
    self.f = freq
    self.d = duty_u16 if duty_u16 is not None else duty * 64
    hw.pwm_set(self.p, self.f, self.d)
  def freq(self, f=None):
    if f is None:
      return self.f
    self.f = f
    hw.pwm_set(self.p, self.f, self.d)
  def duty(self, d=None):
    if d is None:
      return self.d // 64
    self.d = d * 64
    hw.pwm_set(self.p, self.f, self.d)
  def duty_u16(self, d=None):
    if d is None:
      return self.d
    self.d = int(d)
    hw.pwm_set(self.p, self.f, self.d)
  def deinit(self):
    hw.pwm_off(self.p)

class SoftI2C:
  def __init__(self, scl=None, sda=None, freq=400000, timeout=255):
    pass
  def scan(self):
    return list(hw.i2c_scan())
  def writeto(self, addr, buf, stop=True):
    hw.i2c_write(addr, bytes(buf))
    return len(buf)
  def readfrom(self, addr, n, stop=True):
    return bytes(hw.i2c_read(addr, n))
  def writeto_mem(self, addr, reg, buf, addrsize=8):
    hw.i2c_write_mem(addr, reg, bytes(buf))
  def readfrom_mem(self, addr, reg, n, addrsize=8):
    return bytes(hw.i2c_read_mem(addr, reg, n))
class I2C(SoftI2C):
  def __init__(self, id=0, scl=None, sda=None, freq=400000):
    pass

class _SPI:
  def __init__(self, *a, **k):
    pass
  def write(self, b):
    pass
  def read(self, n, w=0):
    return bytes(n)
  def init(self, *a, **k):
    pass

class Timer:
  ONE_SHOT = 0
  PERIODIC = 1
  def __init__(self, id=-1):
    pass
  def init(self, *a, **k):
    hw.log('warn', 'Timer chưa được mô phỏng')
  def deinit(self):
    pass

def time_pulse_us(pin, level, timeout_us=1000000):
  d = hw.sr04_us(pin.id)
  if d <= 0 or d > timeout_us:
    return -1
  return d

def _reset():
  raise SystemExit

sys.modules['machine'] = _Mod(Pin=Pin, ADC=ADC, PWM=PWM, I2C=I2C, SoftI2C=SoftI2C, SPI=_SPI, SoftSPI=_SPI, Timer=Timer,
  time_pulse_us=time_pulse_us, reset=_reset, freq=lambda *a: 240000000, unique_id=lambda: b'\xde\xad\xbe\xef\x00\x01',
  deepsleep=lambda *a: _reset(), lightsleep=lambda *a: None, disable_irq=lambda: 0, enable_irq=lambda s=0: None, UART=_Dummy, RTC=_Dummy)

# ---------- neopixel / sensors ----------
class NeoPixel:
  ORDER = (1, 0, 2, 3)
  def __init__(self, pin, n, bpp=3, timing=0):
    self.pin = pin.id
    self.n = n
    self.bpp = bpp
    self.b = [(0, 0, 0)] * n
    hw.np_reg(self.pin, n)
  def __len__(self):
    return self.n
  def __setitem__(self, i, v):
    self.b[i] = (v[0], v[1], v[2])
  def __getitem__(self, i):
    return self.b[i]
  def fill(self, v):
    self.b = [(v[0], v[1], v[2])] * self.n
  def write(self):
    flat = []
    for c in self.b:
      flat.append(c[0])
      flat.append(c[1])
      flat.append(c[2])
    hw.np_write(self.pin, flat)
sys.modules['neopixel'] = _Mod(NeoPixel=NeoPixel)

class _DHT:
  def __init__(self, pin):
    self.p = pin.id
    self._t = 0
    self._h = 0
    hw.dht_reg(self.p)
  def measure(self):
    v = hw.dht_read()
    self._t = v[0]
    self._h = v[1]
  def temperature(self):
    return self._t
  def humidity(self):
    return self._h
sys.modules['dht'] = _Mod(DHT11=_DHT, DHT22=_DHT)

class _OW:
  def __init__(self, pin):
    self.p = pin.id
class _DS:
  def __init__(self, ow):
    hw.ds_reg(ow.p)
  def scan(self):
    return [b'\x28\xaa\xbb\xcc\xdd\xee\xff\x01']
  def convert_temp(self):
    pass
  def read_temp(self, rom):
    return hw.ds_read()
sys.modules['onewire'] = _Mod(OneWire=_OW)
sys.modules['ds18x20'] = _Mod(DS18X20=_DS)

# ---------- mạng (giả) ----------
class _WLAN:
  def __init__(self, i=0):
    self.c = False
  def active(self, a=None):
    return True
  def connect(self, ssid=None, pw=None):
    hw.log('wifi', 'kết nối ' + str(ssid))
    self.c = True
  def isconnected(self):
    return self.c
  def disconnect(self):
    self.c = False
  def ifconfig(self, *a):
    return ('192.168.1.50', '255.255.255.0', '192.168.1.1', '8.8.8.8')
  def config(self, *a, **k):
    return b'\x24\x6f\x28\xaa\xbb\xcc' if a else None
  def scan(self):
    return []
  def status(self):
    return 3
sys.modules['network'] = _Mod(WLAN=_WLAN, STA_IF=0, AP_IF=1, STAT_GOT_IP=3)
sys.modules['ntptime'] = _Mod(settime=lambda: None)

class _Resp:
  def __init__(self, url):
    self.status_code = 200
    self.text = ''
    self.content = b''
    self.url = url
  def json(self):
    return {}
  def close(self):
    pass
def _get(url, *a, **k):
  hw.log('http', 'GET ' + str(url))
  return _Resp(url)
def _post(url, *a, **k):
  hw.log('http', 'POST ' + str(url))
  return _Resp(url)
_rq = _Mod(get=_get, post=_post, put=_post, delete=_get)
sys.modules['urequests'] = _rq
sys.modules['requests'] = _rq

class MQTTClient:
  def __init__(self, client_id, server, port=0, user=None, password=None, keepalive=0, ssl=False):
    self.cb = None
  def set_callback(self, f):
    self.cb = f
  def connect(self, clean_session=True):
    hw.log('mqtt', 'kết nối máy chủ')
    return 0
  def disconnect(self):
    pass
  def publish(self, topic, msg, retain=False, qos=0):
    hw.log('mqtt', 'gửi ' + str(topic) + ' = ' + str(msg))
  def subscribe(self, topic, qos=0):
    hw.log('mqtt', 'đăng ký ' + str(topic))
  def check_msg(self):
    pass
  def wait_msg(self):
    pass
  def ping(self):
    pass
_um = _Mod(simple=_Mod(MQTTClient=MQTTClient), robust=_Mod(MQTTClient=MQTTClient))
sys.modules['umqtt'] = _um
sys.modules['umqtt.simple'] = _um.simple
sys.modules['umqtt.robust'] = _um.robust

class ESPNow:
  def active(self, a=None):
    return True
  def add_peer(self, mac, *a, **k):
    pass
  def send(self, mac, msg, *a):
    hw.log('espnow', 'gửi ' + str(msg))
    return True
  def recv(self, timeout=0):
    return (None, None)
  def irq(self, f):
    pass
sys.modules['espnow'] = _Mod(ESPNow=ESPNow)

class BLE:
  def active(self, a=None):
    return True
  def irq(self, h):
    pass
  def config(self, *a, **k):
    return b'\x01\x02\x03\x04\x05\x06'
  def gatts_register_services(self, s):
    return tuple(tuple(range(1, len(x[1]) + 1)) for x in s)
  def __getattr__(self, n):
    return lambda *a, **k: None
class _BT:
  BLE = BLE
  class UUID:
    def __init__(self, v):
      self.v = v
  def __getattr__(self, n):
    return 0
sys.modules['bluetooth'] = _BT()
sys.modules['ubluetooth'] = sys.modules['bluetooth']

def _thread_start(f, args=()):
  hw.log('warn', 'Chạy nền (_thread) chưa được mô phỏng')
sys.modules['_thread'] = _Mod(start_new_thread=_thread_start, allocate_lock=_Dummy)
sys.modules['micropython'] = _Mod(const=lambda x: x, schedule=lambda f, a: f(a), kbd_intr=lambda *a: None, mem_info=lambda *a: None, opt_level=lambda *a: 0)
sys.modules['esp32'] = _Mod(raw_temperature=lambda: 128, hall_sensor=lambda: 0)
