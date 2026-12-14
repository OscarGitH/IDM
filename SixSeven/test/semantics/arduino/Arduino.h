// Faux Arduino.h : juste assez de déclarations pour vérifier avec g++ (syntaxe et types) le code généré par
// le compilateur, avec les vrais en-têtes des bibliothèques du sujet (compiler/Arduino Example/lib).
// Ce n'est PAS une compilation pour la carte : les tailles des types diffèrent (int = 16 bits sur Arduino).
#pragma once
#include <stdint.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#define ARDUINO 100
typedef bool boolean;
typedef uint8_t byte;
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define CHANGE 1
#define RISING 3
#define FALLING 2
#define PI 3.1415926535897932384626433832795
#define DEG_TO_RAD 0.017453292519943295769236907684886
extern volatile uint8_t TCCR1B, TCCR2B;
unsigned long millis(void);
unsigned long micros(void);
void delay(unsigned long ms);
void delayMicroseconds(unsigned int us);
int digitalRead(uint8_t pin);
void digitalWrite(uint8_t pin, uint8_t val);
void pinMode(uint8_t pin, uint8_t mode);
void analogWrite(uint8_t pin, int val);
unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout = 1000000L);
void attachInterrupt(uint8_t, void (*)(void), int mode);
class String { public: String(const char* = ""); String(int); String(long); String(double); String operator+(const String&) const; bool operator==(const char*) const; bool operator!=(const char*) const; bool operator==(const String&) const; };
class HardwareSerial { public: void begin(unsigned long); void print(const char*); void print(int); void print(double); void println(const char*); void println(int); void println(double); void println(); void print(unsigned int); void println(unsigned int); void print(long); void println(long); void print(float); void println(float); void print(unsigned long); void println(unsigned long);};
extern HardwareSerial Serial;
extern volatile uint8_t PCMSK0, PCMSK1, PCMSK2, PCICR, PCIFR;
volatile uint8_t* portInputRegister(uint8_t);
volatile uint8_t* portOutputRegister(uint8_t);
volatile uint8_t* portModeRegister(uint8_t);
uint8_t digitalPinToPort(uint8_t);
uint8_t digitalPinToBitMask(uint8_t);
#define ISR(v) extern "C" void v(void)
#define cli()
#define sei()
#define SREG _sreg_stub
extern volatile uint8_t _sreg_stub;
