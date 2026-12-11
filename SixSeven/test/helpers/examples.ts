// Programmes exemples du sujet (README), réutilisés par les tests.

export const SQUARE = `
let void entry () {
    setSpeed(150 in mm) // distance per second (here 150mm/s)
    var int count = 0
    loop count < 5
    {
        count = count + 1
        square()
    }
}

let void square(){
    Forward 30 in cm
    Clock 90
    Forward 300 in mm
    Clock 90
    Forward 30 in cm
    Clock 90
    Forward 300 in mm
    Clock 90
}
`;

export const TIMESTAMP = `
let void entry () {
    setSpeed(200 mm) // distance per second (here 200mm/s)
    var int time = getTimestamp()
    loop time < 60000
    {
        var int dist = getDistance() in cm
        Forward dist - 25 in cm
        Clock 90
        time = getTimestamp()
    }
}
`;
