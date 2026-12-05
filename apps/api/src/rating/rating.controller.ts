import { Controller, Get, Query } from '@nestjs/common';
import { type RatingQuery, ratingQuerySchema, type RatingResponse } from '@club/shared';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { RatingService } from './rating.service';

@Controller('rating')
@Roles('MEMBER', 'CAPTAIN', 'COACH', 'HEAD_COACH', 'ADMIN')
export class RatingController {
  constructor(private readonly rating: RatingService) {}

  @Get()
  get(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(ratingQuerySchema)) query: RatingQuery,
  ): Promise<RatingResponse> {
    return this.rating.get(user, query);
  }
}
