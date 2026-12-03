import { parseOdometerReading } from './odometerParser';

describe('parseOdometerReading', () => {
    it('aceita a leitura e descarta a casa decimal', () => {
        expect(parseOdometerReading('{"odometer": 45210}')).toBe(45210);
        expect(parseOdometerReading('```json\n{"odometer": 45210.7}\n```')).toBe(45210);
    });

    it.each(['{"odometer": null}', '{"odometer": 0}', '{"odometer": -3}', '{"odometer": "45210"}', '{"odometer": 99999999}', 'sem json', '{quebrado}'])(
        'devolve null para %s',
        text => expect(parseOdometerReading(text)).toBeNull(),
    );
});
