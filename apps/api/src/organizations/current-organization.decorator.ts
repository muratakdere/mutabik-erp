import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';
import { OrganizationContext } from './types/organization-context.type';

type OrganizationRequest = Request & {
  organization?: OrganizationContext;
};

export const CurrentOrganization = createParamDecorator(
  (_data: unknown, context: ExecutionContext): OrganizationContext => {
    const request = context
      .switchToHttp()
      .getRequest<OrganizationRequest>();

    return request.organization as OrganizationContext;
  },
);