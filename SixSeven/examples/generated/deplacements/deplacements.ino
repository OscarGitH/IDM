#include <math.h>
#include <PinChangeInt.h>
#include <PinChangeIntConfig.h>
#include <EEPROM.h>
#define _NAMIKI_MOTOR
#include <fuzzy_table.h>
#include <PID_Beta6.h>
#include <MotorWheel.h>
#include <Omni4WD.h>

irqISR(irq1, isr1);
MotorWheel wheel1(3, 2, 4, 5, &irq1);
irqISR(irq2, isr2);
MotorWheel wheel2(11, 12, 14, 15, &irq2);
irqISR(irq3, isr3);
MotorWheel wheel3(9, 8, 16, 17, &irq3);
irqISR(irq4, isr4);
MotorWheel wheel4(10, 7, 18, 19, &irq4);

Omni4WD Omni(&wheel1, &wheel2, &wheel3, &wheel4);

long speedMMPS = 30;          // setSpeed
unsigned long debutProgramme = 0; // getTimestamp() compte depuis le début de entry

// Calibration mesurée sur le robot : facteurs appliqués aux durées des mouvements.
// Pour réajuster : nouvelle valeur = ancienne × voulu / mesuré (voir docs/PART_3_COMPILATEUR.md).
const double CALIBRATION_ROTATION = 0.375;  // Clock 90 tournait de ~240°
const double CALIBRATION_DISTANCE = 2.0;    // Forward 30 cm parcourait ~15 cm
const double CALIBRATION_LATERAL = 2.0;     // Left / Right : non mesuré

// Attente pendant que les moteurs tournent. Omni.delayMS (et pas delay) : c'est lui qui appelle
// PIDRegulate(), sans quoi la vitesse demandée n'est jamais appliquée aux roues.
// delayMS prend un unsigned int (16 bits) : on découpe les longues attentes.
void attendre(unsigned long ms) {
    while (ms > 60000UL) {
        Omni.delayMS(60000U);
        ms -= 60000UL;
    }
    Omni.delayMS(static_cast<unsigned int>(ms));
}

// Capteur à ultrasons, à l'avant du robot.
// TODO : modèle et broches à confirmer avec l'enseignant. Écrit pour un capteur à deux broches
// (trigger / echo, type HC-SR04) ; seules les constantes et lireDistanceMM() sont à adapter.
const int ULTRASON_TRIG = 6;
const int ULTRASON_ECHO = 13;
const unsigned long ULTRASON_TIMEOUT_US = 30000UL; // ~5 m aller-retour

// Distance en mm jusqu'au premier obstacle devant le robot
// (4000 mm, la portée, s'il n'y a pas d'écho ou plus loin : comme le simulateur).
double lireDistanceMM() {
    digitalWrite(ULTRASON_TRIG, LOW);
    delayMicroseconds(2);
    digitalWrite(ULTRASON_TRIG, HIGH);
    delayMicroseconds(10);
    digitalWrite(ULTRASON_TRIG, LOW);
    unsigned long duree = pulseIn(ULTRASON_ECHO, HIGH, ULTRASON_TIMEOUT_US);
    double distance = duree * 0.343 / 2.0; // son : 0,343 mm/µs, aller-retour
    if (duree == 0 || distance > 4000.0) return 4000.0;
    return distance;
}

// entry : exécuté une seule fois (loop() est rappelée à l'infini par l'Arduino)
void setup() {
    TCCR1B = TCCR1B & 0xf8 | 0x01;
    TCCR2B = TCCR2B & 0xf8 | 0x01;
    Omni.PIDEnable(0.31, 0.01, 0, 10);
    pinMode(ULTRASON_TRIG, OUTPUT);
    pinMode(ULTRASON_ECHO, INPUT);

    debutProgramme = millis();
    speedMMPS = (100L);
    {
        const double _distance0 = (10.0 * (50L));
        if (_distance0 != 0 && speedMMPS > 0) {
            if (_distance0 > 0) {
                Omni.setCarAdvance(static_cast<int>(speedMMPS));
            } else {
                Omni.setCarBackoff(static_cast<int>(speedMMPS));
            }
            attendre(static_cast<unsigned long>(fabs(_distance0) * 1000.0 / speedMMPS * CALIBRATION_DISTANCE));
        }
        Omni.setCarStop();
    }
    {
        const double _distance1 = (200L);
        if (_distance1 != 0 && speedMMPS > 0) {
            if (_distance1 > 0) {
                Omni.setCarBackoff(static_cast<int>(speedMMPS));
            } else {
                Omni.setCarAdvance(static_cast<int>(speedMMPS));
            }
            attendre(static_cast<unsigned long>(fabs(_distance1) * 1000.0 / speedMMPS * CALIBRATION_DISTANCE));
        }
        Omni.setCarStop();
    }
    {
        const double _distance2 = (10.0 * (20L));
        if (_distance2 != 0 && speedMMPS > 0) {
            if (_distance2 > 0) {
                Omni.setCarLeft(static_cast<int>(speedMMPS));
            } else {
                Omni.setCarRight(static_cast<int>(speedMMPS));
            }
            attendre(static_cast<unsigned long>(fabs(_distance2) * 1000.0 / speedMMPS * CALIBRATION_LATERAL));
        }
        Omni.setCarStop();
    }
    {
        const double _distance3 = (10.0 * (20L));
        if (_distance3 != 0 && speedMMPS > 0) {
            if (_distance3 > 0) {
                Omni.setCarRight(static_cast<int>(speedMMPS));
            } else {
                Omni.setCarLeft(static_cast<int>(speedMMPS));
            }
            attendre(static_cast<unsigned long>(fabs(_distance3) * 1000.0 / speedMMPS * CALIBRATION_LATERAL));
        }
        Omni.setCarStop();
    }
    {
        const double _angle4 = ((90L) * PI / 180.0);
        if (_angle4 != 0 && speedMMPS > 0) {
            if (_angle4 > 0) {
                Omni.setCarRotateRight(static_cast<int>(speedMMPS));
            } else {
                Omni.setCarRotateLeft(static_cast<int>(speedMMPS));
            }
            const double rotationRadius = sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0);
            attendre(static_cast<unsigned long>(fabs(_angle4) * rotationRadius * 1000.0 / speedMMPS * CALIBRATION_ROTATION));
        }
        Omni.setCarStop();
    }
    {
        const double _angle5 = (((-(90L))) * PI / 180.0);
        if (_angle5 != 0 && speedMMPS > 0) {
            if (_angle5 > 0) {
                Omni.setCarRotateRight(static_cast<int>(speedMMPS));
            } else {
                Omni.setCarRotateLeft(static_cast<int>(speedMMPS));
            }
            const double rotationRadius = sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0);
            attendre(static_cast<unsigned long>(fabs(_angle5) * rotationRadius * 1000.0 / speedMMPS * CALIBRATION_ROTATION));
        }
        Omni.setCarStop();
    }
    {
        const double _angle6 = ((90L) * PI / 180.0);
        if (_angle6 != 0 && speedMMPS > 0) {
            if (_angle6 > 0) {
                Omni.setCarRotateRight(static_cast<int>(speedMMPS));
            } else {
                Omni.setCarRotateLeft(static_cast<int>(speedMMPS));
            }
            const double rotationRadius = sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0);
            attendre(static_cast<unsigned long>(fabs(_angle6) * rotationRadius * 1000.0 / speedMMPS * CALIBRATION_ROTATION));
        }
        Omni.setCarStop();
    }
    {
        const double _angle7 = (1.57);
        if (_angle7 != 0 && speedMMPS > 0) {
            if (_angle7 > 0) {
                Omni.setCarRotateRight(static_cast<int>(speedMMPS));
            } else {
                Omni.setCarRotateLeft(static_cast<int>(speedMMPS));
            }
            const double rotationRadius = sqrt(pow(Omni.getWheelspan() / 2.0, 2) * 2.0);
            attendre(static_cast<unsigned long>(fabs(_angle7) * rotationRadius * 1000.0 / speedMMPS * CALIBRATION_ROTATION));
        }
        Omni.setCarStop();
    }
    speedMMPS = (10.0 * (30L));
    {
        const double _distance8 = (10.0 * (10L));
        if (_distance8 != 0 && speedMMPS > 0) {
            if (_distance8 > 0) {
                Omni.setCarAdvance(static_cast<int>(speedMMPS));
            } else {
                Omni.setCarBackoff(static_cast<int>(speedMMPS));
            }
            attendre(static_cast<unsigned long>(fabs(_distance8) * 1000.0 / speedMMPS * CALIBRATION_DISTANCE));
        }
        Omni.setCarStop();
    }
    Omni.setCarStop();
}

void loop() {
    // rien : le programme est terminé
}
