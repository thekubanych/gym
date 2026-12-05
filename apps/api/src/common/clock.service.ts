import { Injectable } from '@nestjs/common';

/** The only source of "now" in the API, so tests can move time. */
@Injectable()
export class ClockService {
  now(): Date {
    return new Date();
  }
}
