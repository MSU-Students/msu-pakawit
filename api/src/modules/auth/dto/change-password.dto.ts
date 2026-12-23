import { ApiProperty } from "@nestjs/swagger";
import { IsString, MaxLength, MinLength } from "class-validator";

export class ChangePasswordDto {
  @ApiProperty({ example: 'a-long-password' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  oldPassword: string;

  @ApiProperty({ example: 'a-new-password' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  newPassword: string;

  @ApiProperty({ example: 'amina.radiamoda' })
  @IsString()
  @MinLength(3)
  @MaxLength(32)
  username: string;
}